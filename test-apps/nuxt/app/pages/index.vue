<script setup lang="ts">
const { t } = useI18n();
const { number, date, relative } = useFormat();
// 2026-01-01 23:30 UTC: 2 January, 13:30 in the server's (and the app's) Pacific/Kiritimati.
const when = Date.UTC(2026, 0, 1, 23, 30);
// Explicit fields, each call alone: `dateStyle`/`timeStyle` presets and the date-time joiner can
// differ between the server's ICU data (Node) and the browser's (es: "…, 13:30" vs "… a las
// 13:30"), which is a hydration mismatch.
const day = { day: "numeric", month: "numeric" } as const;
const time = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;
</script>

<template>
  <section>
    <h1 data-testid="title">{{ t("home.title") }}</h1>
    <p data-testid="dollar-t">{{ $t("home.subtitle") }}</p>
    <p data-testid="param">{{ t("home.intro", { name: "Ada" }) }}</p>
    <p data-testid="plural">{{ t("plurals.items", { count: 2 }) }}</p>
    <p data-testid="rich">
      <T
        i18n-key="rich_text.nested_simple"
        :components="{
          link: { component: 'a', props: { href: 'https://comvi.io/docs' } },
          bold: 'b',
        }"
      />
    </p>
    <p data-testid="number">{{ number(1234.5) }}</p>
    <p data-testid="date">{{ date(when, day) }} {{ date(when, time) }}</p>
    <p data-testid="relative">{{ relative(when, { numeric: "always" }) }}</p>
  </section>
</template>
