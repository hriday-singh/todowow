import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SignInForm } from "@/components/ds/SignInForm";

describe("SignInForm", () => {
  it("submits trimmed email and exact password with keyboard Enter", async () => {
    const user = userEvent.setup();
    const onSignIn = vi.fn().mockResolvedValue(undefined);

    render(<SignInForm onSignIn={onSignIn} />);

    const emailInput = screen.getByLabelText("Email");
    const passwordInput = screen.getByLabelText("Password");

    await user.type(emailInput, "  owner@example.test  ");
    await user.type(passwordInput, " synthetic pass {Enter}");

    await waitFor(() => {
      expect(onSignIn).toHaveBeenCalledTimes(1);
    });
    expect(onSignIn).toHaveBeenCalledWith("owner@example.test", " synthetic pass ");
  });

  it("validates missing or invalid fields inline without calling onSignIn", async () => {
    const user = userEvent.setup();
    const onSignIn = vi.fn().mockResolvedValue(undefined);

    render(<SignInForm onSignIn={onSignIn} />);

    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter your email address.");
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Email")).toHaveFocus();

    await user.type(screen.getByLabelText("Email"), "not-an-email");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a valid email address.");

    await user.clear(screen.getByLabelText("Email"));
    await user.type(screen.getByLabelText("Email"), "owner@example.test");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter your password.");
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Password")).toHaveFocus();
    expect(onSignIn).not.toHaveBeenCalled();
  });

  it("shows the thrown Error message and preserves both field values on failure", async () => {
    const user = userEvent.setup();
    const onSignIn = vi.fn().mockRejectedValue(new Error("Invalid email or password."));

    render(<SignInForm onSignIn={onSignIn} />);

    const emailInput = screen.getByLabelText("Email");
    const passwordInput = screen.getByLabelText("Password");

    await user.type(emailInput, "owner@example.test");
    await user.type(passwordInput, "wrong-synthetic-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password.");
    expect(emailInput).toHaveValue("owner@example.test");
    expect(passwordInput).toHaveValue("wrong-synthetic-password");
  });

  it("shows loading state, blocks duplicate submits, and clears busy state after completion", async () => {
    const user = userEvent.setup();
    let rejectRequest!: (reason?: unknown) => void;
    const onSignIn = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectRequest = reject;
        }),
    );

    render(<SignInForm onSignIn={onSignIn} />);

    await user.type(screen.getByLabelText("Email"), "owner@example.test");
    await user.type(screen.getByLabelText("Password"), "synthetic-secret");

    const submitButton = screen.getByRole("button", { name: "Sign in" });
    await user.click(submitButton);

    const loadingButton = await screen.findByRole("button", { name: /signing in/i });
    expect(loadingButton).toBeDisabled();
    expect(loadingButton).toHaveAttribute("aria-busy", "true");
    expect(screen.getByLabelText("Email")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Password")).toHaveAttribute("readonly");

    await user.click(loadingButton);
    expect(onSignIn).toHaveBeenCalledTimes(1);

    rejectRequest(new Error("Service unavailable. Try again."));

    expect(await screen.findByRole("alert")).toHaveTextContent("Service unavailable. Try again.");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(screen.getByLabelText("Email")).not.toHaveAttribute("readonly");
    expect(screen.getByLabelText("Password")).not.toHaveAttribute("readonly");
  });

  it("toggles password visibility accessibly and uses mobile-friendly input attributes", async () => {
    const user = userEvent.setup();
    render(<SignInForm onSignIn={vi.fn().mockResolvedValue(undefined)} />);

    const emailInput = screen.getByLabelText("Email");
    const passwordInput = screen.getByLabelText("Password");
    const toggle = screen.getByRole("button", { name: "Show password" });

    expect(emailInput).toHaveAttribute("autocomplete", "email");
    expect(emailInput).toHaveAttribute("inputmode", "email");
    expect(passwordInput).toHaveAttribute("autocomplete", "current-password");
    expect(passwordInput).toHaveAttribute("type", "password");
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    await user.click(toggle);
    expect(passwordInput).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
