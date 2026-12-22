<!--
  Templates with generated catalogs: `$t` (ComponentCustomProperties) and `<T>` are typed by
  the keys; each `@vue-expect-error` must fire (vue-tsc, `pnpm test:types`).
-->
<script setup lang="ts">
import { T, useI18n, type TagComponent } from "../../src";

const { t, locale } = useI18n();
const ShopT = useI18n("shop").T;
const MainT = useI18n("default").T;
// Maps kept in a variable may serve many messages: names this message lacks pass.
const shared = { link: "a", strong: "strong" };
const other = { strong: "strong" };
const open: Record<string, TagComponent> = {};
const tag = "link" as string;
</script>

<template>
  <select v-model="locale">
    <option value="en">en</option>
  </select>
  <p>
    {{ $t("greeting", { name: "Ann" }) }}{{ t("title")
    }}{{ $t("cart.title", { ns: "shop", count: 1 }) }}
  </p>
  <p>
    <!-- @vue-expect-error typo key -->
    {{ $t("greting", { name: "Ann" }) }}
  </p>
  <p>
    <!-- @vue-expect-error missing param -->
    {{ $t("greeting") }}
  </p>
  <T i18n-key="greeting" name="Ann" />
  <!-- A kebab-case attribute is the camelCase param (the binding camelizes it at runtime). -->
  <T i18n-key="welcome" :first-name="'Ann'" />
  <!-- @vue-expect-error missing param: firstName -->
  <T i18n-key="welcome" />
  <!-- eslint-disable-next-line vue/attribute-hyphenation -- the camelCase spelling is typed too -->
  <T i18nKey="cart.title" ns="shop" :count="1" :markers="false" />
  <T i18n-key="terms">
    <template #link="{ children }"
      ><a href="/terms">{{ children }}</a></template
    >
  </T>
  <!-- @vue-expect-error unknown key -->
  <T i18n-key="greting" name="Ann" />
  <!-- @vue-expect-error missing param -->
  <T i18n-key="greeting" />
  <!--
    A misspelt attribute that leaves a required param out (`nmae="Ann"`, DX review item 14)
    is gated by the types bench (vueTypo: vue-tsc's own error count), not here: vue-tsc hides
    the unknown attribute's TS2353, and a hidden error still satisfies @vue-expect-error.
  -->
  <!-- Any other attribute is a param of no message: allowed (nothing falls through). -->
  <T i18n-key="greeting" name="Ann" class="x" />
  <T i18n-key="terms" :components="{ link: 'a' }" />
  <!-- A slot or a `components` entry named after no tag of the message (COMVI-334). -->
  <T i18n-key="terms"
    ><!-- @vue-expect-error a slot name typo --><template #lnk="{ children }">{{
      children
    }}</template></T
  >
  <MainT i18n-key="terms"
    ><!-- @vue-expect-error the same on the bound one --><template #lnk>x</template></MainT
  >
  <T i18n-key="title"
    ><!-- @vue-expect-error a message with no params has no tags --><template #link>x</template></T
  >
  <T i18n-key="greeting" name="Ann"
    ><!-- @vue-expect-error a message with no tags --><template #link>x</template></T
  >
  <T i18n-key="terms"
    ><template #link="{ children }">{{ children.toUpperCase() }}</template></T
  >
  <!-- @vue-expect-error a typo in `components` -->
  <T i18n-key="terms" :components="{ lnk: 'a' }" />
  <!-- @vue-expect-error a name the message lacks beside the right one -->
  <T i18n-key="terms" :components="{ link: 'a', lnk: 'a' }" />
  <!-- @vue-expect-error the same on the bound one -->
  <MainT i18n-key="terms" :components="{ lnk: 'a' }" />
  <!-- @vue-expect-error a message with no tags -->
  <T i18n-key="greeting" name="Ann" :components="{ link: 'a' }" />
  <T i18n-key="terms" :components="shared" />
  <T i18n-key="terms" :components="other" />
  <T i18n-key="title" :components="shared" />
  <T i18n-key="terms" :components="open" />
  <!-- A slot whose name is known at run time only is not checked, nor is a missing one. -->
  <T i18n-key="terms"><template #[tag]>x</template></T>
  <!-- Vue takes a listener on any component. -->
  <T i18n-key="terms" @vue:mounted="() => {}" @click="() => {}" />
  <T i18n-key="terms" />
  <!-- @vue-expect-error a key of another namespace -->
  <T i18n-key="cart.title" :count="1" />
  <ShopT i18n-key="cart.title" :count="2" />
  <!-- @vue-expect-error a default-namespace key on the bound shop <T> -->
  <ShopT i18n-key="greeting" name="x" />
</template>
