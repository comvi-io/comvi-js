<script lang="ts">
  // One message with useI18n(); the number and the date passed into it are formatted with
  // useFormat() from @comvi/svelte/format.
  import { setI18n, useI18n, type I18n } from "@comvi/svelte";
  import { useFormat } from "@comvi/svelte/format";
  declare const __COUNT__: number;
  let { i18n }: { i18n: I18n } = $props();
  setI18n(i18n);
  const { t } = useI18n();
  const f = useFormat();
</script>

<p>{t("line" as never, { count: __COUNT__, price: f.number(1234.5), when: f.date(Date.UTC(2026, 11, 11, 12), { dateStyle: "medium" }) } as never)}</p>
