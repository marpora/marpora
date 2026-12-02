<script lang="ts">
  import { onMount } from 'svelte'
  import { translator, type Language } from '../lib/i18n'
  import { cloudErrorKey, createCourse, listCourses, type CloudCourse } from '../lib/cloud'
  let { language, token, folder, current = null, earlier, onchoose, onlater }: {
    language: Language
    token: string
    /** Display name of the deck folder. */
    folder: string
    /** The folder's course when it is being moved to another one. */
    current?: string | null
    /** Earlier session files in the folder that could be uploaded too. */
    earlier: number
    onchoose: (course: { id: string; name: string }, includeEarlier: boolean) => void
    onlater: () => void
  } = $props()
  const t = $derived(translator(language))
  let courses = $state<CloudCourse[] | null>(null)
  let choice = $state('new'), name = $state(''), includeEarlier = $state(true)
  let busy = $state(false), error = $state('')
  let dialog: HTMLElement

  async function confirm() {
    if (busy) return
    busy = true; error = ''
    try {
      const existing = courses?.find(course => course.id === choice)
      const course = existing ?? await createCourse(token, name.trim())
      onchoose({ id: course.id, name: course.name }, includeEarlier && earlier > 0)
    } catch (cause) { error = t(cloudErrorKey(cause)) } finally { busy = false }
  }
  function escape(event: KeyboardEvent) { if (event.key === 'Escape' && !busy) { event.preventDefault(); onlater() } }
  onMount(() => {
    name = folder
    dialog.focus()
    listCourses(token).then(list => {
      courses = list.filter(course => !course.archived)
      // The course named like the folder is the likely answer.
      choice = courses.find(course => course.id === current)?.id ?? courses.find(course => course.name.toLowerCase() === folder.toLowerCase())?.id ?? courses.at(-1)?.id ?? 'new'
    }, cause => { courses = []; error = t(cloudErrorKey(cause)) })
  })
</script>
<svelte:window onkeydown={escape}/>
<div class="presentation-dialog-backdrop">
  <div class="presentation-dialog course-dialog" bind:this={dialog} tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="course-title" data-testid="course-dialog">
    <h2 id="course-title">{t('courseTitle')}</h2>
    <p>{t('courseText', { folder })}</p>
    <form onsubmit={event => { event.preventDefault(); void confirm() }}>
      <fieldset disabled={busy || courses === null}>
        <legend class="visually-hidden">{t('courseTitle')}</legend>
        {#each courses || [] as course (course.id)}
          <label class="course-option"><input type="radio" name="course" value={course.id} bind:group={choice}/><span>{course.name}</span><small>{t('courseRecords', { count: course.records })}</small></label>
        {/each}
        <label class="course-option"><input type="radio" name="course" value="new" bind:group={choice}/><span>{t('courseNew')}</span></label>
        {#if choice === 'new'}<input class="course-name" aria-label={t('courseName')} maxlength="120" bind:value={name} required/>{/if}
        {#if earlier > 0}<label class="course-earlier"><input type="checkbox" bind:checked={includeEarlier}/><span>{t('courseEarlier', { count: earlier })}</span></label>{/if}
      </fieldset>
      {#if error}<p class="presentation-error" role="alert">{error}</p>{/if}
      <div class="presentation-dialog-actions">
        <button class="quiet-button" type="button" disabled={busy} onclick={onlater}>{t('courseLater')}</button>
        <button class="presentation-primary" type="submit" disabled={busy || courses === null || (choice === 'new' && !name.trim())}>{t('courseUpload')}</button>
      </div>
    </form>
  </div>
</div>
<style>
  .course-dialog fieldset { border: 0; margin: 0; padding: 0; display: grid; gap: 4px; }
  .course-option { display: grid !important; grid-template-columns: auto 1fr auto; align-items: center; gap: 10px; margin: 0 !important; padding: 8px 10px; border-radius: 6px; font-weight: 500 !important; cursor: pointer; }
  .course-option:hover { background: var(--color-paper-2); }
  .course-option small { color: var(--color-muted); }
  .course-name { margin: 2px 0 8px 32px; width: calc(100% - 32px); padding: 9px; border: 1px solid var(--color-rule); border-radius: 5px; background: var(--color-paper-2); color: var(--color-ink); font: inherit; }
  .course-earlier { display: flex !important; gap: 10px; align-items: center; margin: 14px 0 0 !important; font-weight: 400 !important; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
