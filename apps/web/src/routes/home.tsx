import type { Route } from './+types/home';
import { seo } from '@/lib/seo';
import { Workspace } from '@/components/dashboard/workspace';
import { LoginPage } from '@/components/login';
import { isAuthenticated } from '@/lib/auth.server';
import { useState } from 'react';

export function meta({ matches, location }: Route.MetaArgs) {
	return seo({ matches, location }, {
		title: 'Harbor — Docker infrastructure monitoring',
		description: 'Explore Docker containers and hosts, resource utilization, historical charts, logs, health checks, restart and OOM events in one monitoring workspace.',
	});
}

export function loader({ request }: Route.LoaderArgs) {
	return { needsLogin: !isAuthenticated(request) };
}

export default function HomePage({ loaderData }: Route.ComponentProps) {
	const [loggedIn, setLoggedIn] = useState(!loaderData.needsLogin);

	if (!loggedIn) {
		return <LoginPage onLogin={() => setLoggedIn(true)} />;
	}

	return <Workspace />;
}
