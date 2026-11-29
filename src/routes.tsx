import React from 'react';
import { createBrowserRouter, Navigate } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { ActivityPage } from '@/pages/ActivityPage';
import { CustomerDetailPage } from '@/pages/CustomerDetailPage';
import { CustomersPage } from '@/pages/CustomersPage';
import { HomePage } from '@/pages/HomePage';
import { InsightsPage } from '@/pages/InsightsPage';
import { LandingPage } from '@/pages/LandingPage';
import { LegalPage } from '@/pages/LegalPage';
import { LoginPage } from '@/pages/LoginPage';
import { MorePage } from '@/pages/MorePage';
import { OnboardingPage } from '@/pages/OnboardingPage';
import { RemindPage } from '@/pages/RemindPage';
import { SettingsPage } from '@/pages/SettingsPage';

export const router = createBrowserRouter(
  [
    {
      path: '/',
      Component: LandingPage,
    },
    {
      path: '/login',
      Component: LoginPage,
    },
    {
      path: '/onboarding',
      Component: OnboardingPage,
    },
    {
      path: '/privacy',
      element: <LegalPage kind="privacy" />,
    },
    {
      path: '/terms',
      element: <LegalPage kind="terms" />,
    },
    {
      path: '/app',
      Component: AppShell,
      children: [
        {
          index: true,
          element: <Navigate to="/app/home" replace />,
        },
        {
          path: 'home',
          Component: HomePage,
        },
        {
          path: 'customers',
          Component: CustomersPage,
        },
        {
          path: 'customers/:id',
          Component: CustomerDetailPage,
        },
        {
          path: 'activity',
          Component: ActivityPage,
        },
        {
          path: 'remind',
          Component: RemindPage,
        },
        {
          path: 'more',
          Component: MorePage,
        },
        {
          path: 'insights',
          Component: InsightsPage,
        },
        {
          path: 'settings',
          Component: SettingsPage,
        },
      ],
    },
    {
      path: '*',
      element: <Navigate to="/" replace />,
    },
  ],
  {
    basename: import.meta.env.BASE_URL,
  },
);
