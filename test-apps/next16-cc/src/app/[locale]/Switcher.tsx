"use client";
import { Link, useSwitchLocalePath } from "@comvi/next";

export function Switcher() {
  const to = useSwitchLocalePath();
  return <Link href={to("uk")}>uk</Link>;
}
