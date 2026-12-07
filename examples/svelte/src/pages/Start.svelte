<script lang="ts">
  import { useI18n } from '@comvi/svelte';
  import { name } from '../name';
  import { p } from '../router';

  const { t } = useI18n();
</script>

<div class="start">
  <p class="widget">{t('greeting.hello', { name: $name })}</p>
  <a class="cta" href={p('/features')}>{t('demo.start.cta')}</a>
</div>
