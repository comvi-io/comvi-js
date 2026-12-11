<script lang="ts">
  // The plural, the number and the date in one ICU message, formatted by intl-messageformat.
  import { _ } from "svelte-i18n";
</script>

<p>{$_("line", { values: { count: 2, price: 1234.5, when: new Date(Date.UTC(2026, 11, 11, 12)) } })}</p>
