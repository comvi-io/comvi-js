<script lang="ts">
  // The plural with useI18n(), the number and the date with useFormat() from @comvi/svelte/format.
  import { setI18n, useI18n, type I18n } from "@comvi/svelte";
  import { useFormat } from "@comvi/svelte/format";
  let { i18n }: { i18n: I18n } = $props();
  setI18n(i18n);
  const { t } = useI18n();
  const f = useFormat();
</script>

<p>{t("items" as never, { count: 2 } as never)} · {f.number(1234.5)} · {f.date(Date.UTC(2026, 11, 11, 12), { dateStyle: "medium" })}</p>
