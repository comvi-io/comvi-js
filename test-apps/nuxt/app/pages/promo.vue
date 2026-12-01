<template>
  <div>
    <PageMark page="/promo" />
    <!-- Lot C1: the page is switched off in German: an inert link, no URL. -->
    <NuxtLinkLocale data-testid="promo-de" to="/promo" locale="de">de</NuxtLinkLocale>
    <NuxtLinkLocale data-testid="promo-uk" to="/promo" locale="uk">uk</NuxtLinkLocale>
  </div>
</template>
