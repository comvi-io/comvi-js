<script setup lang="ts">
// The plural with t(), the number with n() and the date with d() and inline options. The same
// output as the Comvi app with useFormat().
const { t, n, d } = useI18n();
const when = new Date(Date.UTC(2026, 11, 11, 12));
</script>

<template>
  <p>
    {{ t("items", 2) }} · {{ n(1234.5) }} · {{ d(when, { dateStyle: "medium", timeZone: "UTC" }) }}
  </p>
</template>
