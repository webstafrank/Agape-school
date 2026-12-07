import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PasswordInput } from "./PasswordInput";

function Form({ onSubmit = vi.fn() }: { onSubmit?: () => void }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <label htmlFor="pw">Password</label>
      <p id="pw-hint">Capital and small letters count.</p>
      <PasswordInput id="pw" name="password" autoComplete="current-password" aria-describedby="pw-hint" />
      <button type="submit">Sign in</button>
    </form>
  );
}

describe("PasswordInput", () => {
  it("starts hidden, keeps its label, caption and other attributes", () => {
    render(<Form />);
    const input = screen.getByLabelText("Password");
    expect(input).toHaveAttribute("type", "password");
    expect(input).toHaveAttribute("name", "password");
    expect(input).toHaveAttribute("autocomplete", "current-password");
    expect(input).toHaveAccessibleDescription("Capital and small letters count.");
    const toggle = screen.getByRole("button", { name: "Show password" });
    expect(toggle).toHaveAttribute("aria-controls", "pw");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("stops phones and spellcheckers changing or reading the password while it is shown", async () => {
    const user = userEvent.setup();
    render(<Form />);
    const input = screen.getByLabelText("Password");
    for (const state of ["hidden", "shown"]) {
      expect(input, state).toHaveAttribute("autocapitalize", "none");
      expect(input, state).toHaveAttribute("autocorrect", "off");
      expect(input, state).toHaveAttribute("spellcheck", "false");
      if (state === "hidden") await user.click(screen.getByRole("button", { name: "Show password" }));
    }
    expect(input).toHaveAttribute("type", "text");
  });

  it("says out loud whether the password is now shown or hidden", async () => {
    const user = userEvent.setup();
    render(<Form />);
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(screen.getByRole("status")).toHaveTextContent("Your password is shown.");
    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(screen.getByRole("status")).toHaveTextContent("Your password is hidden.");
  });

  it("shows and hides what was typed, without losing it", async () => {
    const user = userEvent.setup();
    render(<Form />);
    const input = screen.getByLabelText("Password");
    await user.type(input, "Blue-Heron-42");

    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(input).toHaveAttribute("type", "text");
    expect(input).toHaveValue("Blue-Heron-42");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveTextContent("Hide");

    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(input).toHaveAttribute("type", "password");
    expect(input).toHaveValue("Blue-Heron-42");
  });

  it("never submits the form when pressed", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<Form onSubmit={onSubmit} />);
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("hides the password again when the form is submitted, so the browser never saves it as plain text", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<Form onSubmit={onSubmit} />);
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");

    fireEvent.submit(screen.getByRole("button", { name: "Sign in" }).closest("form")!);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    expect(screen.getByRole("button", { name: "Show password" })).toBeInTheDocument();
  });

  it("works with the keyboard", async () => {
    const user = userEvent.setup();
    render(<Form />);
    await user.click(screen.getByLabelText("Password"));
    await user.tab();
    expect(screen.getByRole("button", { name: "Show password" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");
    await user.keyboard(" ");
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    expect(screen.getByRole("button", { name: "Show password" })).toHaveFocus();
  });
});
