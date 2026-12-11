<script lang="ts">
  import ConsumerApp from "./ConsumerApp.svelte";

  // Two components side by side, each setting the same instance, in one server render.
  let { i18n }: Record<string, any> = $props();
</script>

<ConsumerApp {i18n} />
<ConsumerApp {i18n} />
