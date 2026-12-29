// @vitest-environment node
import { execFileSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { expect, it } from "vitest";
import type { ProjectScope } from "@todowow/shared";
import { actor, authenticate } from "./auth";
import {
  attachmentAudience,
  detectImageType,
  resolveAttachmentConfig,
  validAttachmentName,
  type AttachmentConfig,
  type AttachmentTestHooks,
} from "./attachments";
import { attachmentsRequest } from "./attachments-http";
import { inboxRequest } from "./inbox-http";
import { createService } from "./service";

const MIGRATIONS = [
  "001-private-inbox",
  "002-auth",
  "003-private-links",
  "004-projects",
  "005-workspace",
  "006-scheduling",
  "007-views-and-subtasks",
  "008-table-and-focus",
  "009-attachments",
  "010-project-sharing",
];

function createTestEnv() {
  const dir = mkdtempSync(join(tmpdir(), "tw-attachments-"));
  const file = join(dir, "test.sqlite");
  const storageDir = join(dir, "attachments");
  const origin = "http://localhost:3000";
  const password = randomBytes(20).toString("hex");
  const env = { ...process.env, BETTER_AUTH_URL: origin, TODOWOW_DB: file };

  writeFileSync(file, "");
  const service = createService(file, origin, randomBytes(32).toString("hex"));
  const { db } = service;
  for (const name of MIGRATIONS) {
    db.exec(readFileSync(`migrations/${name}.sql`, "utf8"));
  }

  const jsonReq = (path: string, body: unknown, cookie = "", source = origin) =>
    new Request(`${origin}/api/${path}`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json", origin: source, cookie },
    });

  const uploadReq = (
    meta: { scope: ProjectScope; taskId: string | null; id: string; name: string },
    bytes: Uint8Array,
    cookie = "",
    opts?: { origin?: string; contentType?: string; contentLength?: string | null; rawHeader?: string },
  ) => {
    const headers = new Headers({
      origin: opts?.origin ?? origin,
      "content-type": opts?.contentType ?? "application/octet-stream",
      cookie,
      "x-todowow-upload": opts?.rawHeader ?? encodeURIComponent(JSON.stringify(meta)),
    });
    if (opts?.contentLength !== undefined && opts.contentLength !== null) {
      headers.set("content-length", opts.contentLength);
    }
    return new Request(`${origin}/api/attachments/upload`, {
      method: "POST",
      body: new Uint8Array(bytes),
      headers,
    });
  };

  const inviteFor = (address: string) => {
    const link = execFileSync(process.execPath, ["scripts/invite.mjs", address], { env, encoding: "utf8" });
    return new URL(link.trim()).hash.slice("#invite=".length);
  };

  const projectCli = (...args: string[]) =>
    execFileSync(process.execPath, ["scripts/project.mjs", ...args], { env, encoding: "utf8" }).trim();

  const enroll = async (email: string) => {
    const res = await authenticate(
      service,
      jsonReq("auth/accept-invite", { email, password, invite: inviteFor(email) }),
    );
    expect(res.status).toBe(200);
    const cookie = res.headers.getSetCookie()[0].split(";")[0];
    const userId = await actor(service, new Headers({ cookie }));
    expect(userId).toBeTruthy();
    const scopeRes = await inboxRequest(
      service,
      new Request(`${origin}/api/inbox/scope`, { headers: { cookie } }),
    );
    expect(scopeRes.status).toBe(200);
    const account = (await scopeRes.json()) as { ownerId: string; generation: string };
    return { email, userId: userId!, cookie, account };
  };

  const createProjectWithGrant = (name: string, ownerEmail: string, ownerAccount: { ownerId: string; generation: string }) => {
    const projectId = projectCli("create", name, ownerEmail);
    const row = db
      .prepare("SELECT grant_id FROM project_grants WHERE project_id = ? AND user_id = ?")
      .get(projectId, ownerAccount.ownerId);
    const grantId = String(row?.grant_id);
    return {
      projectId,
      grantId,
      scope: { ...ownerAccount, projectId, grantId } satisfies ProjectScope,
    };
  };

  const grantMember = (projectId: string, email: string, memberAccount: { ownerId: string; generation: string }) => {
    const grantId = projectCli("grant", projectId, email);
    return { ...memberAccount, projectId, grantId } satisfies ProjectScope;
  };

  const createTask = (
    projectId: string,
    createdBy: string,
    title: string,
    parentId: string | null = null,
  ) => {
    const id = randomUUID();
    db.prepare(
      "INSERT INTO tasks (id, project_id, parent_id, created_by, title) VALUES (?, ?, ?, ?, ?)",
    ).run(id, projectId, parentId, createdBy, title);
    return id;
  };

  const call = (
    action: string,
    body: unknown,
    cookie = "",
    config: AttachmentConfig = { dir: storageDir, maxBytes: 25_000_000 },
    hooks?: AttachmentTestHooks,
    source = origin,
  ) => attachmentsRequest(service, jsonReq(`attachments/${action}`, body, cookie, source), { config, hooks });

  const upload = (
    meta: { scope: ProjectScope; taskId: string | null; id: string; name: string },
    bytes: Uint8Array,
    cookie = "",
    config: AttachmentConfig = { dir: storageDir, maxBytes: 25_000_000 },
    hooks?: AttachmentTestHooks,
    opts?: { origin?: string; contentType?: string; contentLength?: string | null; rawHeader?: string },
  ) => attachmentsRequest(service, uploadReq(meta, bytes, cookie, opts), { config, hooks });

  const listDir = (sub: string) => {
    const full = join(storageDir, sub);
    return existsSync(full) ? readdirSync(full) : [];
  };

  const cleanup = () => {
    service.close();
    rmSync(dir, { recursive: true, force: true });
  };

  return {
    dir,
    file,
    storageDir,
    origin,
    service,
    db,
    enroll,
    projectCli,
    createProjectWithGrant,
    grantMember,
    createTask,
    call,
    upload,
    listDir,
    cleanup,
  };
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function makePng(width = 64, height = 48): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 4, background: { r: 220, g: 76, b: 62, alpha: 0.5 } },
  })
    .png()
    .toBuffer();
}

async function makeJpegWithExif(): Promise<Buffer> {
  return sharp({
    create: { width: 80, height: 40, channels: 3, background: { r: 40, g: 120, b: 200 } },
  })
    .withMetadata({ orientation: 6 })
    .withExifMerge({
      IFD0: {
        Make: "SyntheticCam",
        Model: "TestUnit-9000",
        ImageDescription: "PRIVATE-LOCATION-MARKER",
      },
      IFD3: {
        GPSLatitudeRef: "N",
        GPSLatitude: "37/1 46/1 29/1",
        GPSLongitudeRef: "W",
        GPSLongitude: "122/1 25/1 10/1",
      },
    })
    .jpeg({ quality: 95 })
    .toBuffer();
}

async function makeWebpWithExif(): Promise<Buffer> {
  return sharp({
    create: { width: 64, height: 64, channels: 4, background: { r: 30, g: 160, b: 90, alpha: 1 } },
  })
    .withExif({
      IFD0: {
        Make: "SyntheticWebp",
        ImageDescription: "PRIVATE-WEBP-MARKER",
      },
    })
    .webp({ quality: 90 })
    .toBuffer();
}

function makeFakeHeicHeader(brand = "heic"): Buffer {
  const buf = Buffer.alloc(64, 0);
  buf.writeUInt32BE(24, 0);
  buf.write("ftyp", 4, 4, "ascii");
  buf.write(brand.padEnd(4, " "), 8, 4, "ascii");
  buf.writeUInt32BE(0, 12);
  buf.write("mif1", 16, 4, "ascii");
  buf.write("heic", 20, 4, "ascii");
  return buf;
}

it("validates image config, filenames, and magic-byte sniffing", () => {
  expect(resolveAttachmentConfig({ TODOWOW_DB: "/data/app/todowow.sqlite" })).toEqual({
    dir: expect.stringMatching(/attachments$/),
    maxBytes: 25_000_000,
  });
  expect(
    resolveAttachmentConfig({
      TODOWOW_ATTACHMENT_DIR: "/custom/files",
      TODOWOW_ATTACHMENT_MAX_BYTES: "123456",
    }),
  ).toEqual({
    dir: expect.stringMatching(/files$/),
    maxBytes: 123456,
  });
  expect(() => resolveAttachmentConfig({})).toThrow("Unavailable");
  expect(() => resolveAttachmentConfig({ TODOWOW_DB: "/x/db.sqlite", TODOWOW_ATTACHMENT_MAX_BYTES: "0" })).toThrow("Unavailable");
  expect(() => resolveAttachmentConfig({ TODOWOW_DB: "/x/db.sqlite", TODOWOW_ATTACHMENT_MAX_BYTES: "-5" })).toThrow("Unavailable");
  expect(() => resolveAttachmentConfig({ TODOWOW_DB: "/x/db.sqlite", TODOWOW_ATTACHMENT_MAX_BYTES: "abc" })).toThrow("Unavailable");

  expect(validAttachmentName("brief.png")).toBe(true);
  expect(validAttachmentName("Screenshot 2026-12-30.HEIC")).toBe(true);
  expect(validAttachmentName("")).toBe(false);
  expect(validAttachmentName(" brief.png")).toBe(false);
  expect(validAttachmentName("../evil.png")).toBe(false);
  expect(validAttachmentName("a/b.png")).toBe(false);
  expect(validAttachmentName("a\\b.png")).toBe(false);
  expect(validAttachmentName("a\nb.png")).toBe(false);
  expect(validAttachmentName("a".repeat(256))).toBe(false);

  expect(detectImageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
  expect(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
  expect(detectImageType(Buffer.from("RIFF\x00\x00\x00\x00WEBP"))).toBe("image/webp");
  for (const brand of ["heic", "heix", "hevc", "hevx", "mif1", "msf1"]) {
    expect(detectImageType(makeFakeHeicHeader(brand))).toBe("image/heic");
  }
  expect(detectImageType(makeFakeHeicHeader("avif"))).toBeNull();
  expect(detectImageType(Buffer.from("GIF89a......"))).toBeNull();
  expect(detectImageType(Buffer.from("<svg></svg>"))).toBeNull();
  expect(detectImageType(Buffer.from("<html></html>"))).toBeNull();
  expect(detectImageType(Buffer.from("%PDF-1.7"))).toBeNull();
  expect(detectImageType(Buffer.from([0x89, 0x50]))).toBeNull();
});

it("handles PNG, JPEG (EXIF/GPS stripped & oriented), WebP, HEIC pipeline, and rejects invalid bytes", async () => {
  const ctx = createTestEnv();
  try {
    const owner = await ctx.enroll("owner@example.test");
    const project = ctx.createProjectWithGrant("Briefs", owner.email, owner.account);
    const taskId = ctx.createTask(project.projectId, owner.userId, "Review brief");

    // 1. PNG brief.png on "Review brief" task.
    const pngBytes = await makePng(1600, 900);
    const pngId = randomUUID();
    const pngUpload = await ctx.upload({ scope: project.scope, taskId, id: pngId, name: "brief.png" }, pngBytes, owner.cookie);
    expect(pngUpload.status).toBe(200);
    expect(pngUpload.headers.get("cache-control")).toBe("private, no-store");
    expect(await pngUpload.json()).toEqual({
      id: pngId,
      name: "brief.png",
      size: pngBytes.byteLength,
      type: "image/png",
      canRemove: true,
    });

    // Original preserved byte-for-byte with safe download headers.
    const pngDown = await ctx.call("download", { scope: project.scope, taskId, id: pngId }, owner.cookie);
    expect(pngDown.status).toBe(200);
    expect(pngDown.headers.get("cache-control")).toBe("private, no-store");
    expect(pngDown.headers.get("content-type")).toBe("image/png");
    expect(pngDown.headers.get("x-content-type-options")).toBe("nosniff");
    expect(pngDown.headers.get("content-disposition")).toContain('filename="brief.png"');
    expect(sha256(new Uint8Array(await pngDown.arrayBuffer()))).toBe(sha256(pngBytes));

    // Preview is JPEG, resized to <= 1200 max edge, stripped of metadata.
    const pngPrev = await ctx.call("preview", { scope: project.scope, taskId, id: pngId }, owner.cookie);
    expect(pngPrev.status).toBe(200);
    expect(pngPrev.headers.get("cache-control")).toBe("private, no-store");
    expect(pngPrev.headers.get("content-type")).toBe("image/jpeg");
    expect(pngPrev.headers.get("x-content-type-options")).toBe("nosniff");
    const pngPrevBuf = Buffer.from(await pngPrev.arrayBuffer());
    const pngPrevMeta = await sharp(pngPrevBuf).metadata();
    expect(pngPrevMeta.format).toBe("jpeg");
    expect(pngPrevMeta.width).toBe(1200);
    expect(pngPrevMeta.height).toBe(675);
    expect(pngPrevMeta.exif).toBeUndefined();

    // 2. JPEG with EXIF Orientation + GPS metadata: original kept, preview stripped & auto-oriented.
    const jpegBytes = await makeJpegWithExif();
    const origJpegMeta = await sharp(jpegBytes).metadata();
    expect(origJpegMeta.exif).toBeDefined();
    expect(origJpegMeta.orientation).toBe(6);

    const jpegId = randomUUID();
    const jpegUpload = await ctx.upload({ scope: project.scope, taskId, id: jpegId, name: "photo.jpg" }, jpegBytes, owner.cookie);
    expect(jpegUpload.status).toBe(200);
    const jpegDownBuf = Buffer.from(
      await (await ctx.call("download", { scope: project.scope, taskId, id: jpegId }, owner.cookie)).arrayBuffer(),
    );
    expect(sha256(jpegDownBuf)).toBe(sha256(jpegBytes));
    expect((await sharp(jpegDownBuf).metadata()).exif).toBeDefined();

    const jpegPrevBuf = Buffer.from(
      await (await ctx.call("preview", { scope: project.scope, taskId, id: jpegId }, owner.cookie)).arrayBuffer(),
    );
    const jpegPrevMeta = await sharp(jpegPrevBuf).metadata();
    expect(jpegPrevMeta.format).toBe("jpeg");
    expect(jpegPrevMeta.width).toBe(40);
    expect(jpegPrevMeta.height).toBe(80);
    expect(jpegPrevMeta.exif).toBeUndefined();
    expect(jpegPrevMeta.iptc).toBeUndefined();
    expect(jpegPrevMeta.xmp).toBeUndefined();
    const jpegPrevAscii = jpegPrevBuf.toString("latin1");
    expect(jpegPrevAscii).not.toContain("PRIVATE-LOCATION-MARKER");
    expect(jpegPrevAscii).not.toContain("SyntheticCam");

    // 3. WebP with EXIF metadata: original kept, preview JPEG stripped.
    const webpBytes = await makeWebpWithExif();
    const webpId = randomUUID();
    const webpUpload = await ctx.upload({ scope: project.scope, taskId, id: webpId, name: "shot.webp" }, webpBytes, owner.cookie);
    expect(webpUpload.status).toBe(200);
    const webpDownBuf = Buffer.from(
      await (await ctx.call("download", { scope: project.scope, taskId, id: webpId }, owner.cookie)).arrayBuffer(),
    );
    expect(sha256(webpDownBuf)).toBe(sha256(webpBytes));
    const webpPrevBuf = Buffer.from(
      await (await ctx.call("preview", { scope: project.scope, taskId, id: webpId }, owner.cookie)).arrayBuffer(),
    );
    const webpPrevMeta = await sharp(webpPrevBuf).metadata();
    expect(webpPrevMeta.format).toBe("jpeg");
    expect(webpPrevMeta.exif).toBeUndefined();
    expect(webpPrevBuf.toString("latin1")).not.toContain("PRIVATE-WEBP-MARKER");

    // 4a. Real heic-decode rejects malformed HEIC and mif1/AV1 with 415 and leaves no files.
    const badHeicId = randomUUID();
    const badHeicRes = await ctx.upload(
      { scope: project.scope, taskId, id: badHeicId, name: "bad.heic" },
      makeFakeHeicHeader("heic"),
      owner.cookie,
    );
    expect(badHeicRes.status).toBe(415);

    const avifAsMif1 = Buffer.from(
      await sharp({ create: { width: 8, height: 8, channels: 4, background: { r: 220, g: 76, b: 62, alpha: 1 } } })
        .avif()
        .toBuffer(),
    );
    avifAsMif1.write("mif1", 8, 4, "ascii");
    const av1Res = await ctx.upload(
      { scope: project.scope, taskId, id: randomUUID(), name: "av1.heic" },
      avifAsMif1,
      owner.cookie,
    );
    expect(av1Res.status).toBe(415);

    // 4b. HEIC decode -> real Sharp preview pipeline (synthetic RGBA pixels via decodeHeic hook).
    const heicBytes = makeFakeHeicHeader("heic");
    const heicId = randomUUID();
    const heicUpload = await ctx.upload(
      { scope: project.scope, taskId, id: heicId, name: "phone.heic" },
      heicBytes,
      owner.cookie,
      { dir: ctx.storageDir, maxBytes: 25_000_000 },
      {
        decodeHeic: async () => ({
          width: 16,
          height: 12,
          data: new Uint8ClampedArray(16 * 12 * 4).fill(200),
        }),
      },
    );
    expect(heicUpload.status).toBe(200);
    expect(await heicUpload.json()).toEqual({
      id: heicId,
      name: "phone.heic",
      size: heicBytes.byteLength,
      type: "image/heic",
      canRemove: true,
    });
    const heicPrevBuf = Buffer.from(
      await (await ctx.call("preview", { scope: project.scope, taskId, id: heicId }, owner.cookie)).arrayBuffer(),
    );
    const heicPrevMeta = await sharp(heicPrevBuf).metadata();
    expect(heicPrevMeta.format).toBe("jpeg");
    expect(heicPrevMeta.width).toBe(16);
    expect(heicPrevMeta.height).toBe(12);
    expect(heicPrevMeta.exif).toBeUndefined();
    const heicDownBuf = Buffer.from(
      await (await ctx.call("download", { scope: project.scope, taskId, id: heicId }, owner.cookie)).arrayBuffer(),
    );
    expect(sha256(heicDownBuf)).toBe(sha256(heicBytes));

    // 5. Invalid payloads rejected with 415 (or 400 for empty) and leave zero temp/orphan files.
    const invalidCases: Array<[string, Buffer, number]> = [
      ["empty.png", Buffer.alloc(0), 400],
      ["fake.png", Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), 415],
      ["corrupt.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]), 415],
      ["anim.gif", Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00\x00;"), 415],
      ["doc.pdf", Buffer.from("%PDF-1.7\n"), 415],
    ];
    for (const [name, data, expectedStatus] of invalidCases) {
      const res = await ctx.upload({ scope: project.scope, taskId, id: randomUUID(), name }, data, owner.cookie);
      expect(res.status).toBe(expectedStatus);
    }
    expect(ctx.listDir("orig")).toHaveLength(4);
    expect(ctx.listDir("prev")).toHaveLength(4);
    expect(ctx.listDir("tmp")).toHaveLength(0);

    // 6. Project-level attachment (taskId: null) stays separate from task attachments.
    const projectImgId = randomUUID();
    const projectImg = await makePng(32, 32);
    expect(
      (await ctx.upload({ scope: project.scope, taskId: null, id: projectImgId, name: "cover.png" }, projectImg, owner.cookie))
        .status,
    ).toBe(200);
    const projectList = (await (await ctx.call("list", { scope: project.scope, taskId: null, after: null }, owner.cookie)).json()) as {
      items: Array<{ id: string }>;
      after: string | null;
      limit: number;
    };
    expect(projectList.items.map(i => i.id)).toEqual([projectImgId]);
    expect(projectList.after).toBeNull();
    expect(projectList.limit).toBe(25_000_000);
  } finally {
    ctx.cleanup();
  }
}, 30000);

it("enforces configurable size boundary, idempotent retries, interrupted upload recovery, and replay prevention after removal", async () => {
  const ctx = createTestEnv();
  try {
    const owner = await ctx.enroll("owner@example.test");
    const project = ctx.createProjectWithGrant("Limits", owner.email, owner.account);
    const taskId = ctx.createTask(project.projectId, owner.userId, "Review brief");

    const pngBytes = await makePng(64, 48);
    const exactConfig: AttachmentConfig = { dir: ctx.storageDir, maxBytes: pngBytes.byteLength };
    const overConfig: AttachmentConfig = { dir: ctx.storageDir, maxBytes: pngBytes.byteLength - 1 };

    // Exact boundary succeeds.
    const id = randomUUID();
    const okRes = await ctx.upload({ scope: project.scope, taskId, id, name: "brief.png" }, pngBytes, owner.cookie, exactConfig);
    expect(okRes.status).toBe(200);

    // Limit + 1 rejected both without Content-Length and with Content-Length.
    const tooBig1 = await ctx.upload(
      { scope: project.scope, taskId, id: randomUUID(), name: "brief.png" },
      pngBytes,
      owner.cookie,
      overConfig,
    );
    expect(tooBig1.status).toBe(413);
    const tooBig2 = await ctx.upload(
      { scope: project.scope, taskId, id: randomUUID(), name: "brief.png" },
      pngBytes,
      owner.cookie,
      overConfig,
      undefined,
      { contentLength: String(pngBytes.byteLength) },
    );
    expect(tooBig2.status).toBe(413);

    // List reports configured limit in bytes.
    const listRes = await (await ctx.call("list", { scope: project.scope, taskId, after: null }, owner.cookie, exactConfig)).json();
    expect(listRes).toMatchObject({ limit: pngBytes.byteLength, after: null });

    // Identical retry succeeds safely.
    const retryRes = await ctx.upload({ scope: project.scope, taskId, id, name: "brief.png" }, pngBytes, owner.cookie, exactConfig);
    expect(retryRes.status).toBe(200);
    expect(await retryRes.json()).toMatchObject({ id, name: "brief.png", size: pngBytes.byteLength, type: "image/png" });

    // Reusing same ID with altered name, bytes, or target returns 409 Conflict.
    const otherBytes = await makePng(32, 32);
    expect((await ctx.upload({ scope: project.scope, taskId, id, name: "other.png" }, pngBytes, owner.cookie)).status).toBe(409);
    expect((await ctx.upload({ scope: project.scope, taskId, id, name: "brief.png" }, otherBytes, owner.cookie)).status).toBe(409);
    expect((await ctx.upload({ scope: project.scope, taskId: null, id, name: "brief.png" }, pngBytes, owner.cookie)).status).toBe(409);

    // Interrupted upload (error during beforeConvert) leaves no DB row or files; retry succeeds.
    const retryId = randomUUID();
    const interrupted = await ctx.upload(
      { scope: project.scope, taskId, id: retryId, name: "brief.png" },
      pngBytes,
      owner.cookie,
      exactConfig,
      {
        beforeConvert: () => {
          throw new Error("simulated drop");
        },
      },
    );
    expect(interrupted.status).toBe(503);
    expect(ctx.listDir("orig")).toHaveLength(1);
    expect(ctx.listDir("tmp")).toHaveLength(0);
    const recovered = await ctx.upload({ scope: project.scope, taskId, id: retryId, name: "brief.png" }, pngBytes, owner.cookie, exactConfig);
    expect(recovered.status).toBe(200);

    // Removal deletes files, preserves tombstone, makes reads 404, and blocks replay with 409.
    const removeRes = await ctx.call("remove", { scope: project.scope, taskId, id }, owner.cookie, exactConfig);
    expect(removeRes.status).toBe(200);
    expect(await removeRes.json()).toEqual({ ok: true });
    expect((await ctx.call("remove", { scope: project.scope, taskId, id }, owner.cookie, exactConfig)).status).toBe(200);

    expect(existsSync(join(ctx.storageDir, "orig", id))).toBe(false);
    expect(existsSync(join(ctx.storageDir, "prev", `${id}.jpg`))).toBe(false);
    expect((await ctx.call("preview", { scope: project.scope, taskId, id }, owner.cookie)).status).toBe(404);
    expect((await ctx.call("download", { scope: project.scope, taskId, id }, owner.cookie)).status).toBe(404);
    expect((await ctx.upload({ scope: project.scope, taskId, id, name: "brief.png" }, pngBytes, owner.cookie)).status).toBe(409);

    // DB trigger prevents restoring a removed tombstone.
    expect(() =>
      ctx.db.prepare("UPDATE attachments SET removed = 0, removed_at = NULL WHERE id = ?").run(id),
    ).toThrow(/Removed attachment cannot be restored/);

    // Pagination returns 50 items per page with deterministic cursor.
    const pageTaskId = ctx.createTask(project.projectId, owner.userId, "Many images");
    const smallPng = await makePng(8, 8);
    const uploadedIds: string[] = [];
    for (let i = 0; i < 52; i += 1) {
      const itemId = randomUUID();
      uploadedIds.push(itemId);
      const res = await ctx.upload(
        { scope: project.scope, taskId: pageTaskId, id: itemId, name: `img-${i}.png` },
        smallPng,
        owner.cookie,
      );
      expect(res.status).toBe(200);
    }
    const page1 = (await (
      await ctx.call("list", { scope: project.scope, taskId: pageTaskId, after: null }, owner.cookie)
    ).json()) as { items: Array<{ id: string }>; after: string | null; limit: number };
    expect(page1.items).toHaveLength(50);
    expect(page1.after).toBe(page1.items[49].id);

    const page2 = (await (
      await ctx.call("list", { scope: project.scope, taskId: pageTaskId, after: page1.after }, owner.cookie)
    ).json()) as { items: Array<{ id: string }>; after: string | null; limit: number };
    expect(page2.items).toHaveLength(2);
    expect(page2.after).toBeNull();
    expect([...page1.items, ...page2.items].map(i => i.id)).toEqual(uploadedIds.sort());
  } finally {
    ctx.cleanup();
  }
}, 45000);

it("enforces access control, remover rules, rate limits, and permission changes during conversion and download", async () => {
  const ctx = createTestEnv();
  try {
    const owner = await ctx.enroll("owner@example.test");
    const memberA = await ctx.enroll("member-a@example.test");
    const memberB = await ctx.enroll("member-b@example.test");

    const project = ctx.createProjectWithGrant("Shared", owner.email, owner.account);
    const scopeA = ctx.grantMember(project.projectId, memberA.email, memberA.account);
    const scopeB = ctx.grantMember(project.projectId, memberB.email, memberB.account);
    const taskId = ctx.createTask(project.projectId, owner.userId, "Review brief");
    const pngBytes = await makePng(32, 32);

    // HTTP guards: origin, session, content-type, header shape, unknown action.
    expect((await ctx.call("list", { scope: project.scope, taskId, after: null }, owner.cookie, undefined, undefined, "https://evil.test")).status).toBe(403);
    expect((await ctx.call("list", { scope: project.scope, taskId, after: null })).status).toBe(401);
    expect((await ctx.call("list", { scope: project.scope, taskId, after: null }, memberA.cookie)).status).toBe(401);
    expect((await ctx.call("list", { scope: { ...project.scope, generation: "stale" }, taskId, after: null }, owner.cookie)).status).toBe(409);
    expect((await ctx.call("unknown", { scope: project.scope, taskId }, owner.cookie)).status).toBe(404);
    expect((await ctx.upload({ scope: project.scope, taskId, id: randomUUID(), name: "brief.png" }, pngBytes, owner.cookie, undefined, undefined, { contentType: "image/png" })).status).toBe(415);
    expect((await ctx.upload({ scope: project.scope, taskId, id: randomUUID(), name: "brief.png" }, pngBytes, owner.cookie, undefined, undefined, { rawHeader: "not-json" })).status).toBe(400);

    // Member A uploads brief.png.
    const aId = randomUUID();
    expect((await ctx.upload({ scope: scopeA, taskId, id: aId, name: "brief.png" }, pngBytes, memberA.cookie)).status).toBe(200);

    // Owner sees canRemove: true; Member A sees canRemove: true; Member B sees canRemove: false.
    const listOwner = (await (await ctx.call("list", { scope: project.scope, taskId, after: null }, owner.cookie)).json()) as {
      items: Array<{ canRemove: boolean }>;
    };
    const listA = (await (await ctx.call("list", { scope: scopeA, taskId, after: null }, memberA.cookie)).json()) as {
      items: Array<{ canRemove: boolean }>;
    };
    const listB = (await (await ctx.call("list", { scope: scopeB, taskId, after: null }, memberB.cookie)).json()) as {
      items: Array<{ canRemove: boolean }>;
    };
    expect(listOwner.items[0].canRemove).toBe(true);
    expect(listA.items[0].canRemove).toBe(true);
    expect(listB.items[0].canRemove).toBe(false);

    // Member B cannot remove Member A's attachment, and gets forbidden (NOT revoked).
    const deniedRemove = await ctx.call("remove", { scope: scopeB, taskId, id: aId }, memberB.cookie);
    expect(deniedRemove.status).toBe(403);
    expect(await deniedRemove.json()).toEqual({ error: "forbidden" });

    // Owner uploads an attachment; Member A cannot remove it, owner can remove Member A's.
    const ownerImgId = randomUUID();
    expect((await ctx.upload({ scope: project.scope, taskId, id: ownerImgId, name: "owner.png" }, pngBytes, owner.cookie)).status).toBe(200);
    expect((await ctx.call("remove", { scope: scopeA, taskId, id: ownerImgId }, memberA.cookie)).status).toBe(403);
    expect((await ctx.call("remove", { scope: project.scope, taskId, id: aId }, owner.cookie)).status).toBe(200);

    // Permission revoked during conversion aborts upload with 403 and leaves no DB row or files.
    const duringConvertId = randomUUID();
    const convertRevoke = await ctx.upload(
      { scope: scopeB, taskId, id: duringConvertId, name: "race.png" },
      pngBytes,
      memberB.cookie,
      { dir: ctx.storageDir, maxBytes: 25_000_000 },
      {
        beforeConvert: () => {
          ctx.projectCli("revoke", project.projectId, memberB.email);
        },
      },
    );
    expect(convertRevoke.status).toBe(403);
    expect(await convertRevoke.json()).toEqual({ error: "revoked" });
    expect(existsSync(join(ctx.storageDir, "orig", duringConvertId))).toBe(false);
    expect(ctx.listDir("tmp")).toHaveLength(0);
    expect(ctx.db.prepare("SELECT 1 FROM attachments WHERE id = ?").get(duringConvertId)).toBeUndefined();

    // Re-grant Member B and verify permission revoked during download/preview leaks zero bytes.
    const scopeB2 = ctx.grantMember(project.projectId, memberB.email, memberB.account);
    const afterReadRevoke = await ctx.call(
      "download",
      { scope: scopeB2, taskId, id: ownerImgId },
      memberB.cookie,
      { dir: ctx.storageDir, maxBytes: 25_000_000 },
      {
        afterRead: () => {
          ctx.projectCli("revoke", project.projectId, memberB.email);
        },
      },
    );
    expect(afterReadRevoke.status).toBe(403);
    expect(await afterReadRevoke.json()).toEqual({ error: "revoked" });

    // Removal during preview read returns 404 and leaks zero bytes.
    const duringReadRemove = await ctx.call(
      "preview",
      { scope: project.scope, taskId, id: ownerImgId },
      owner.cookie,
      { dir: ctx.storageDir, maxBytes: 25_000_000 },
      {
        afterRead: () => {
          ctx.db.prepare("UPDATE attachments SET removed = 1, removed_at = ? WHERE id = ?").run(new Date().toISOString(), ownerImgId);
        },
      },
    );
    expect(duringReadRemove.status).toBe(404);

    // Exhausted rate limit returns 429.
    ctx.db.exec("UPDATE request_limits SET hits = 1200, minute = unixepoch() / 60 WHERE bucket = 'attachments'");
    expect((await ctx.call("list", { scope: project.scope, taskId, after: null }, owner.cookie)).status).toBe(429);
  } finally {
    ctx.cleanup();
  }
}, 30000);

it("computes subtree audience and confirmation, moves attachments via DB triggers, and protects deleted tasks", async () => {
  const ctx = createTestEnv();
  try {
    const owner = await ctx.enroll("owner@example.test");
    const collab = await ctx.enroll("collab@example.test");
    const fromProject = ctx.createProjectWithGrant("Source", owner.email, owner.account);
    const toProject = ctx.createProjectWithGrant("Destination", owner.email, owner.account);
    const collabToScope = ctx.grantMember(toProject.projectId, collab.email, collab.account);

    const rootTaskId = ctx.createTask(fromProject.projectId, owner.userId, "Review brief");
    const childTaskId = ctx.createTask(fromProject.projectId, owner.userId, "Subtask 1", rootTaskId);
    const grandChildTaskId = ctx.createTask(fromProject.projectId, owner.userId, "Subtask 2", childTaskId);
    const deletedChildId = ctx.createTask(fromProject.projectId, owner.userId, "Deleted child", rootTaskId);

    const pngBytes = await makePng(24, 24);
    const rootImgId = randomUUID();
    const childImgId = randomUUID();
    const grandImgId = randomUUID();
    const removedChildImgId = randomUUID();
    const deletedChildImgId = randomUUID();

    for (const [tId, aId, name] of [
      [rootTaskId, rootImgId, "brief.png"],
      [childTaskId, childImgId, "child.png"],
      [grandChildTaskId, grandImgId, "grand.png"],
      [childTaskId, removedChildImgId, "removed.png"],
      [deletedChildId, deletedChildImgId, "gone.png"],
    ] as const) {
      expect(
        (await ctx.upload({ scope: fromProject.scope, taskId: tId, id: aId, name }, pngBytes, owner.cookie)).status,
      ).toBe(200);
    }

    // Remove one child attachment and soft-delete deletedChildId.
    expect((await ctx.call("remove", { scope: fromProject.scope, taskId: childTaskId, id: removedChildImgId }, owner.cookie)).status).toBe(200);
    ctx.db.prepare("UPDATE tasks SET deleted = 1, deleted_at = ? WHERE id = ?").run(new Date().toISOString(), deletedChildId);

    // Deleted task returns 404 across API endpoints.
    expect((await ctx.call("list", { scope: fromProject.scope, taskId: deletedChildId, after: null }, owner.cookie)).status).toBe(404);
    expect((await ctx.call("preview", { scope: fromProject.scope, taskId: deletedChildId, id: deletedChildImgId }, owner.cookie)).status).toBe(404);
    expect((await ctx.call("download", { scope: fromProject.scope, taskId: deletedChildId, id: deletedChildImgId }, owner.cookie)).status).toBe(404);
    expect((await ctx.call("remove", { scope: fromProject.scope, taskId: deletedChildId, id: deletedChildImgId }, owner.cookie)).status).toBe(404);
    expect((await ctx.upload({ scope: fromProject.scope, taskId: deletedChildId, id: randomUUID(), name: "new.png" }, pngBytes, owner.cookie)).status).toBe(404);

    // DB constraints protect deleted tasks and cross-project mismatches.
    expect(() =>
      ctx.db.prepare(`
        INSERT INTO attachments (id, project_id, task_id, uploaded_by, name, mime_type, byte_size, sha256, storage_key, preview_key)
        VALUES (?, ?, ?, ?, 'x.png', 'image/png', 10, ?, ?, ?)
      `).run(randomUUID(), fromProject.projectId, deletedChildId, owner.userId, "a".repeat(64), `orig/${randomUUID()}`, `prev/${randomUUID()}.jpg`),
    ).toThrow(/Attachment task missing or deleted/);
    expect(() =>
      ctx.db.prepare("UPDATE attachments SET task_id = ? WHERE id = ?").run(deletedChildId, rootImgId),
    ).toThrow(/Attachment task mismatch/);
    expect(() =>
      ctx.db.prepare("UPDATE attachments SET project_id = ? WHERE id = ?").run(toProject.projectId, rootImgId),
    ).toThrow(/Attachment task mismatch/);
    expect(() => ctx.db.prepare("DELETE FROM tasks WHERE id = ?").run(deletedChildId)).toThrow(/FOREIGN KEY/);

    // Subtree audience includes root + child + grandchild (3 active attachments), excludes removed and deleted subtree.
    const audRes = await ctx.call(
      "audience",
      {
        scope: fromProject.scope,
        taskId: rootTaskId,
        toGrantId: toProject.grantId,
        toProjectId: toProject.projectId,
      },
      owner.cookie,
    );
    expect(audRes.status).toBe(200);
    const aud1 = (await audRes.json()) as { count: number; audience: string[]; confirmation: string };
    expect(aud1.count).toBe(3);
    expect(aud1.audience).toEqual([collab.email, owner.email].sort());
    expect(aud1.confirmation).toMatch(/^[a-f0-9]{64}$/);
    expect(aud1).toEqual(attachmentAudience(ctx.db, rootTaskId, fromProject.projectId, toProject.projectId));

    // audience rejects null taskId and invalid toGrantId.
    expect(
      (await ctx.call("audience", { scope: fromProject.scope, taskId: null, toGrantId: toProject.grantId, toProjectId: toProject.projectId }, owner.cookie))
        .status,
    ).toBe(400);
    expect(
      (await ctx.call("audience", { scope: fromProject.scope, taskId: rootTaskId, toGrantId: randomUUID(), toProjectId: toProject.projectId }, owner.cookie))
        .status,
    ).toBe(403);

    // Revoking and re-granting collaborator changes destination grant_id and invalidates confirmation.
    ctx.projectCli("revoke", toProject.projectId, collab.email);
    const audAfterRevoke = attachmentAudience(ctx.db, rootTaskId, fromProject.projectId, toProject.projectId);
    expect(audAfterRevoke.audience).toEqual([owner.email]);
    expect(audAfterRevoke.confirmation).not.toBe(aud1.confirmation);

    const collabRegrantScope = ctx.grantMember(toProject.projectId, collab.email, collab.account);
    expect(collabRegrantScope.grantId).not.toBe(collabToScope.grantId);
    const audAfterRegrant = attachmentAudience(ctx.db, rootTaskId, fromProject.projectId, toProject.projectId);
    expect(audAfterRegrant.audience).toEqual([collab.email, owner.email].sort());
    expect(audAfterRegrant.confirmation).not.toBe(aud1.confirmation);

    // Moving root + non-deleted descendants triggers sync_attachments_project_on_task_move on all rows.
    ctx.db.exec("BEGIN IMMEDIATE");
    ctx.db.prepare("UPDATE tasks SET parent_id = NULL, project_id = ? WHERE id = ?").run(toProject.projectId, rootTaskId);
    ctx.db.prepare("UPDATE tasks SET project_id = ? WHERE id IN (?, ?)").run(toProject.projectId, childTaskId, grandChildTaskId);
    ctx.db.exec("COMMIT");

    const movedRows = ctx.db
      .prepare("SELECT id, project_id FROM attachments WHERE id IN (?, ?, ?, ?) ORDER BY id")
      .all(rootImgId, childImgId, grandImgId, removedChildImgId);
    expect(movedRows.every(r => String(r.project_id) === toProject.projectId)).toBe(true);

    // Deleted child attachment stayed in source project and preserved in DB.
    const stayedRow = ctx.db.prepare("SELECT project_id FROM attachments WHERE id = ?").get(deletedChildImgId);
    expect(String(stayedRow?.project_id)).toBe(fromProject.projectId);

    // Collaborator in destination project can now list and download moved attachments.
    const movedList = (await (
      await ctx.call("list", { scope: collabRegrantScope, taskId: grandChildTaskId, after: null }, collab.cookie)
    ).json()) as { items: Array<{ id: string; canRemove: boolean }> };
    expect(movedList.items).toEqual([expect.objectContaining({ id: grandImgId, canRemove: false })]);
    expect((await ctx.call("download", { scope: collabRegrantScope, taskId: grandChildTaskId, id: grandImgId }, collab.cookie)).status).toBe(200);
    // Old project scope returns 404.
    expect((await ctx.call("download", { scope: fromProject.scope, taskId: grandChildTaskId, id: grandImgId }, owner.cookie)).status).toBe(404);

    // Permission change during upload on deleted task fails 404 and leaves no file.
    const raceTaskId = ctx.createTask(toProject.projectId, owner.userId, "About to delete");
    const delRaceId = randomUUID();
    const delRaceRes = await ctx.upload(
      { scope: toProject.scope, taskId: raceTaskId, id: delRaceId, name: "brief.png" },
      pngBytes,
      owner.cookie,
      { dir: ctx.storageDir, maxBytes: 25_000_000 },
      {
        beforeConvert: () => {
          ctx.db.prepare("UPDATE tasks SET deleted = 1, deleted_at = ? WHERE id = ?").run(new Date().toISOString(), raceTaskId);
        },
      },
    );
    expect(delRaceRes.status).toBe(404);
    expect(existsSync(join(ctx.storageDir, "orig", delRaceId))).toBe(false);
    expect(ctx.listDir("tmp")).toHaveLength(0);
  } finally {
    ctx.cleanup();
  }
}, 30000);
