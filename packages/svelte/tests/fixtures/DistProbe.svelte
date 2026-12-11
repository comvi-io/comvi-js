<script lang="ts">
  // The BUILT binding (dist), not the source.
  import { useI18n } from "../../dist/index.js";

  const r = useI18n();
</script>

<p>{r.t("hi")}</p>
