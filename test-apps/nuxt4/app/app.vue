<script setup lang="ts">
// `<html lang dir>` comes from the module (`comvi.head`, on by default); the SEO links from
// `useLocaleHead()`.
const { t, locale, setLocale } = useI18n();
const switchLocalePath = useSwitchLocalePath();
const localePath = useLocalePath();
useLocaleHead({ origin: "https://example.com" });
// Layout state the e2e expects to survive navigations and locale switches (no remount).
const count = ref(0);
const SWITCHES = ["en", "uk", "de", "fr", "de-AT"];
// Ordinary navigations of the user's own code (the e2e runs them while a switch loads).
const router = useRouter();
// comvi-e2e (COMVI-12): a switch to the English post on screen as a component, before the page's values.
// Only on a post: on Nuxt 4.0.0 `route.fullPath` of a non-ASCII path is decoded on the server and
// percent-encoded in the browser, a mismatch of its own.
const route = useRoute();
const toPlurals = () => localePath("/plurals");
const goPlurals = async () => {
  await navigateTo(toPlurals());
};
const pickLocale = (event: Event) =>
  navigateTo(switchLocalePath((event.target as HTMLSelectElement).value));
</script>

<template>
  <div>
    <nav>
      <span data-testid="nav-locale">{{ locale }}</span>
      <NuxtLinkLocale data-testid="nav-home" to="/">{{ t("nav.home") }}</NuxtLinkLocale>
      <NuxtLink data-testid="nav-admin" :to="localePath('/admin')">admin</NuxtLink>
      <NuxtLink data-testid="nav-account" :to="localePath('/account')">account</NuxtLink>
      <NuxtLink data-testid="nav-plurals" :to="localePath('/plurals')">{{
        t("nav.plurals")
      }}</NuxtLink>
      <NuxtLink
        v-for="l in SWITCHES"
        :key="l"
        :data-testid="`switch-${l}`"
        :to="switchLocalePath(l)"
        >{{ l }}</NuxtLink
      >
      <NuxtLinkLocale data-testid="link-uk" to="/admin" locale="uk">uk admin</NuxtLinkLocale>
      <NuxtLinkLocale
        v-if="route.path.startsWith('/post/')"
        data-testid="switch-link-de"
        :to="route.fullPath"
        locale="de"
        >de</NuxtLinkLocale
      >
      <!-- The client's cookie rule: a plain link to another locale's URL of a page without a
           German URL. -->
      <NuxtLink data-testid="raw-uk-promo" to="/uk/akciya">uk promo</NuxtLink>
      <!-- comvi-e2e (lot D1): a switch to fr, on another domain in the domains stands -->
      <NuxtLinkLocale data-testid="link-fr" to="/about" locale="fr">fr about</NuxtLinkLocale>
      <button data-testid="direct-uk" @click="setLocale('uk')">uk</button>
      <button data-testid="push-plurals" @click="router.push(toPlurals())">push</button>
      <button data-testid="goto-plurals" @click="navigateTo(toPlurals())">goto</button>
      <button data-testid="await-goto-plurals" @click="goPlurals">await goto</button>
      <select data-testid="select-locale" :value="locale" @change="pickLocale">
        <option v-for="l in SWITCHES" :key="l" :value="l">{{ l }}</option>
      </select>
      <button data-testid="layout-count" @click="count++">{{ count }}</button>
    </nav>
    <main><NuxtPage /></main>
  </div>
</template>
