<script>
    // Which mark is which server.
    import { servers } from './data.js';
</script>

<div class="key">{#each Object.entries(servers) as [id, name] (id)}<span><i class={id}></i>{name}</span>{/each}</div>

<style>
    .key { display: flex; flex-wrap: wrap; gap: 6px 16px; }
    span { display: inline-flex; align-items: center; gap: 7px; color: var(--tt-paper); }
    i { width: 5px; height: 5px; background: var(--tt-cpp); }
    i.enet { width: 5px; height: 5px; background: var(--tt-enet); clip-path: polygon(40% 0, 60% 0, 60% 20%, 80% 20%, 80% 40%, 100% 40%, 100% 60%, 80% 60%, 80% 80%, 60% 80%, 60% 100%, 40% 100%, 40% 80%, 20% 80%, 20% 60%, 0 60%, 0 40%, 20% 40%, 20% 20%, 40% 20%); }
</style>
