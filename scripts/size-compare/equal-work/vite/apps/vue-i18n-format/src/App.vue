<script setup lang="ts">
import { useI18n } from "vue-i18n";
const { t, n, d } = useI18n();
const count = 2;
const when = new Date(Date.UTC(2026, 11, 11, 12));
</script>
<template>
  <p>{{ t("items", count) }} · {{ n(1234.5) }} · {{ d(when, "medium") }}</p>
</template>
