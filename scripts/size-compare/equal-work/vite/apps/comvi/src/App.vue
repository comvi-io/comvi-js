<script setup lang="ts">
import { useI18n } from "@comvi/vue";
const { t } = useI18n();
const count = 2;
</script>
<template>
  <p>{{ t("items", { count }) }}</p>
</template>
