import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard,
  Store,
  Users,
  Menu as MenuIcon,
  Table,
  ShoppingCart,
  FileText,
  CreditCard,
  BarChart3,
  Scan,
  Settings,
  Shield
} from 'lucide-react';

const adminRoutes = [
  { path: '/admin/dashboard', name: 'Dashboard', icon: LayoutDashboard },
  { path: '/admin/restaurants', name: 'Restaurants', icon: Store },
  { path: '/admin/audit-logs', name: 'Audit Logs', icon: Shield },
];

const ownerRoutes = [
  { path: '/owner/dashboard', name: 'Dashboard', icon: LayoutDashboard },
  { path: '/owner/restaurant', name: 'Restaurant', icon: Store },
  { path: '/owner/tables', name: 'Tables', icon: Table },
  { path: '/owner/menu', name: 'Menu', icon: MenuIcon },
  { path: '/owner/ocr', name: 'OCR Tasks', icon: Scan },
  { path: '/owner/orders', name: 'Orders', icon: ShoppingCart },
  { path: '/owner/reports', name: 'Reports', icon: BarChart3 },
  { path: '/owner/billing', name: 'Billing', icon: CreditCard },
];

export function Sidebar() {
  const { user } = useAuth();
  const location = useLocation();

  const routes = user?.role === 'admin' ? adminRoutes : ownerRoutes;

  return (
    <div className="hidden md:flex md:w-64 md:flex-col">
      <div className="flex flex-col flex-grow pt-5 bg-card border-r overflow-y-auto">
        <div className="flex items-center flex-shrink-0 px-4">
          <span className="text-lg font-semibold text-foreground">
            {user?.role === 'admin' ? 'Admin Panel' : 'Restaurant CMS'}
          </span>
        </div>
        <div className="mt-8 flex-grow flex flex-col">
          <nav className="flex-1 px-2 space-y-1">
            {routes.map((route) => {
              const isActive = location.pathname === route.path;
              return (
                <Link
                  key={route.path}
                  to={route.path}
                  className={cn(
                    'group flex items-center px-2 py-2 text-sm font-medium rounded-md transition-colors',
                    isActive
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                  )}
                >
                  <route.icon className="mr-3 h-5 w-5" />
                  {route.name}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
    </div>
  );
}