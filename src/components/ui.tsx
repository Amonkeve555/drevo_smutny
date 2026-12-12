import type { ButtonHTMLAttributes, HTMLAttributes, Ref } from "react";
export function Card({
  className = "",
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return <div className={`card ${className}`} {...props} />;
}
export function Button({
  className = "",
  primary = false,
  ref,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  primary?: boolean;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type="button"
      className={`${primary ? "primary" : ""} ${className}`}
      {...props}
    />
  );
}
