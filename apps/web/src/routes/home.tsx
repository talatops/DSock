import type { Route } from './+types/home';
import { seo } from '@/lib/seo';
import { Workspace } from '@/components/dashboard/workspace';
export function meta({ matches, location }: Route.MetaArgs) {
 return seo({ matches, location }, { title: 'Harbor — Docker infrastructure monitoring', description: 'Explore Docker containers and hosts, resource utilization, historical charts, logs, health checks, restart and OOM events in one monitoring workspace.', image: 'https://images.hostinger.com/18edc082-a728-439b-b4d5-01312bb54eca/484714dc-edd3-432c-9835-e9c93cc72d2a.png', jsonLd: [{ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Harbor', description: 'Docker infrastructure monitoring workspace' }, { '@context': 'https://schema.org', '@type': 'Organization', name: 'Harbor' }] });
}
export default function HomePage() { return <Workspace/>; }
