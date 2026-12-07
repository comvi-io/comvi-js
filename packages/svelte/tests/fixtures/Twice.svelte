<script lang="ts">
  import { setI18n } from "../../src";
  import ConsumerApp from "./ConsumerApp.svelte";

  // The same instance set again below: a layout and a page of one server render.
  let { i18n }: Record<string, any> = $props();
  // svelte-ignore state_referenced_locally
  setI18n(i18n);
</script>

<ConsumerApp {i18n} />
