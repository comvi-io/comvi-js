<script lang="ts">
  import { useI18n } from "../../src";

  // A bound <T> never re-targets: each reads its own namespace whatever `ns` says.
  const Bare = useI18n().T as any;
  const Def = useI18n("default").T as any;
  const ShopT = useI18n("shop").T as any;
</script>

<p><Bare i18nKey="title" ns="shop" />|<Def i18nKey="title" ns="shop" />|<ShopT
    i18nKey="title"
    ns="default"
  /></p>
