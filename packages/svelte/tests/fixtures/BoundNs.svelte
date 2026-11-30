<script lang="ts">
  import { useI18n } from "../../src";

  // A project with no `default` namespace (N1): the bound <T> of useI18n() takes `ns`.
  const T = useI18n().T as any;
  const ShopT = useI18n("shop").T as any;
</script>

<p><T i18nKey="title" ns="shop" />|<ShopT i18nKey="title" ns={undefined} /></p>
