// Finds the tool and component placeholders Hugo rendered and brings each one to life as it nears the screen.
// Every tool lives in its own shadow root, so article styles and Totem styles never touch each other.
import { mount } from 'svelte';
import Shell from './lib/Shell.svelte';

const tools = {
    netcode: () => import('./tools/Netcode.svelte'),
    snapshots: () => import('./tools/Snapshots.svelte'),
    controller: () => import('./tools/Controller.svelte'),
    sequencer: () => import('./tools/Sequencer.svelte'),
    link: () => import('./tools/LinkBudget.svelte'),
    size: () => import('./tools/Size.svelte'),
    catalog: () => import('./catalog/Catalog.svelte'),
    component: () => import('./catalog/Single.svelte'),
    chart: () => import('./charts/Chart.svelte'), // the NodeStrike paper's figures, see layouts/shortcodes/paperchart.html
    // Totem's own demos (totem/examples/)
    console: () => import('./examples/landing/consoles/Consoles.svelte'),
    recipes: () => import('./examples/Recipes.svelte'),
    parallax: () => import('./examples/ParallaxTrial.svelte'),
};

const sizes = { size: 'fixed', console: 'natural', recipes: 'natural', parallax: 'natural' };

async function start(host) {
    const load = tools[host.dataset.tt];
    if (!load) return console.error(`No Totem tool named "${host.dataset.tt}". Try: ${Object.keys(tools).join(', ')}`);
    try {
        const props = JSON.parse(host.querySelector('script[type="application/json"]')?.textContent || '{}');
        const { default: View } = await load();
        const target = host.attachShadow({ mode: 'open' });
        mount(Shell, { target, props: { View, props, host, size: sizes[host.dataset.tt] } });
        host.dataset.ready = '';
    } catch (error) {
        console.error(error);
        host.dataset.failed = '';
    }
}

const near = new IntersectionObserver(entries => {
    for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        near.unobserve(target);
        start(target);
    }
}, { rootMargin: '600px' });

for (const host of document.querySelectorAll('[data-tt]')) near.observe(host);
