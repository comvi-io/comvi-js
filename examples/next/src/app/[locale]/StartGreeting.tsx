"use client";

import { useEffect } from "react";
import { useI18n } from "@comvi/next";
import { useName } from "./NameProvider";

export function StartGreeting() {
  const { t } = useI18n();
  const [name] = useName();

  // A marker the end-to-end suite waits for (the page has hydrated); an app does not need it.
  useEffect(() => {
    document.documentElement.dataset.hydrated = "true";
  }, []);

  return (
    <p className="widget" data-testid="greeting">
      {t("greeting.hello", { name })}
    </p>
  );
}
