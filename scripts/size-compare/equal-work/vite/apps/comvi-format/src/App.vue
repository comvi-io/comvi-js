<script setup lang="ts">
import { useI18n } from "@comvi/vue";
import { useFormat } from "@comvi/vue/format";
const { t } = useI18n();
const f = useFormat();
const count = 2;
const when = new Date(Date.UTC(2026, 11, 11, 12));
</script>
<template>
  <p>
    {{ t("items", { count }) }} · {{ f.number(1234.5) }} ·
    {{ f.date(when, { dateStyle: "medium" }) }}
  </p>
</template>
