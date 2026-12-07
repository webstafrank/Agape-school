"use client";

import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { passwordToggle as copy } from "@/content/portal";
import { fieldClass } from "@/lib/styles";
import { PortalIcon } from "./PortalIcon";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "className"> & { id: string };

/**
 * A password box with a Show / Hide button inside it, so people can check what they typed.
 *
 * - The button shows "Show" or "Hide"; screen readers hear "Show password" / "Hide password", and a
 *   polite status line says "Your password is shown/hidden" after each press (some screen readers
 *   don't re-read a focused button's new name).
 * - It is type="button", so pressing it never submits the form.
 * - While shown, the box is a plain text field: auto-capitalise, autocorrect and spellcheck are off
 *   so a phone can't change the password as it is typed, and enhanced spellcheck never sends it anywhere.
 * - The password is hidden again whenever the form submits (the GOV.UK pattern), so the browser
 *   never stores it as plain text. Trade-off: after a failed attempt, people press Show again to check.
 */
export function PasswordInput({ id, ...input }: Props) {
  const [shown, setShown] = useState(false);
  const [status, setStatus] = useState("");
  const word = shown ? copy.hide : copy.show;
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const hide = () => {
      setShown(false);
      setStatus("");
    };
    form.addEventListener("submit", hide);
    return () => form.removeEventListener("submit", hide);
  }, []);

  function toggle() {
    setShown(!shown);
    setStatus(shown ? copy.hiddenStatus : copy.shownStatus);
  }

  return (
    <div className="relative">
      <input
        ref={ref}
        id={id}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        {...input}
        type={shown ? "text" : "password"}
        className={`${fieldClass} pr-24`}
      />
      <button
        type="button"
        onClick={toggle}
        aria-controls={id}
        // The visible word starts the spoken name ("Show password"), so voice users can say what they see.
        aria-label={`${word} ${copy.what}`}
        // Sits inside the field's right edge, as tall as the field (about 42px): a comfortable tap target.
        className="absolute inset-y-0 right-0 mt-1 flex min-w-11 items-center gap-1.5 rounded-r-lg px-3 text-sm font-bold text-primary-800 hover:bg-primary-50"
      >
        <PortalIcon name={shown ? "eyeOff" : "eye"} className="h-5 w-5" />
        {word}
      </button>
      <p role="status" className="sr-only">
        {status}
      </p>
    </div>
  );
}
