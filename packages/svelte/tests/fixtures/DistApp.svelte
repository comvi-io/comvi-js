<script lang="ts">
  // The BUILT binding (dist), not the source.
  import { setI18n } from "../../dist/index.js";
  import DistProbe from "./DistProbe.svelte";

  let { i18n }: Record<string, any> = $props();
  // svelte-ignore state_referenced_locally
  setI18n(i18n);
</script>

<DistProbe />
