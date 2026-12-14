<script lang="ts">
  // Control: ComviFormat.svelte without useFormat() (the plural only).
  import { setI18n, useI18n, type I18n } from "@comvi/svelte";
  let { i18n }: { i18n: I18n } = $props();
  setI18n(i18n);
  declare const __COUNT__: number;
  const { t } = useI18n();
</script>

<p>{t("items" as never, { count: __COUNT__ } as never)}</p>
