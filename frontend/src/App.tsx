import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { SocketProvider } from '@/contexts/SocketContext';
import { Layout } from '@/components/Layout/Layout';
import { Toaster } from '@/components/ui/toaster';

// Auth pages
import { Login } from '@/pages/auth/Login';
import { Register } from '@/pages/auth/Register';

// Admin pages
import { AdminDashboard } from '@/pages/admin/AdminDashboard';
import { RestaurantManagement } from '@/pages/admin/RestaurantManagement';

// Owner pages
import { OwnerDashboard } from '@/pages/owner/OwnerDashboard';
import { MenuManagement } from '@/pages/owner/MenuManagement';
import { OrderManagement } from '@/pages/owner/OrderManagement';

const queryClient = new QueryClient();

function ProtectedRoute({ children, allowedRoles }: { children: React.ReactNode; allowedRoles: string[] }) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <>{children}</>;
}

function AppRoutes() {
  const { user } = useAuth();

  return (
    <Routes>
      {/* Public routes */}
      <Route path="/login" element={user ? <Navigate to="/dashboard" replace /> : <Login />} />
      <Route path="/register" element={user ? <Navigate to="/dashboard" replace /> : <Register />} />

      {/* Dashboard redirect */}
      <Route path="/dashboard" element={
        user?.role === 'admin' ? <Navigate to="/admin/dashboard" replace /> :
        user?.role === 'owner' ? <Navigate to="/owner/dashboard" replace /> :
        <Navigate to="/login" replace />
      } />

      {/* Admin routes */}
      <Route path="/admin/dashboard" element={
        <ProtectedRoute allowedRoles={['admin']}>
          <Layout>
            <AdminDashboard />
          </Layout>
        </ProtectedRoute>
      } />
      <Route path="/admin/restaurants" element={
        <ProtectedRoute allowedRoles={['admin']}>
          <Layout>
            <RestaurantManagement />
          </Layout>
        </ProtectedRoute>
      } />

      {/* Owner routes */}
      <Route path="/owner/dashboard" element={
        <ProtectedRoute allowedRoles={['owner']}>
          <Layout>
            <OwnerDashboard />
          </Layout>
        </ProtectedRoute>
      } />
      <Route path="/owner/menu" element={
        <ProtectedRoute allowedRoles={['owner']}>
          <Layout>
            <MenuManagement />
          </Layout>
        </ProtectedRoute>
      } />
      <Route path="/owner/orders" element={
        <ProtectedRoute allowedRoles={['owner']}>
          <Layout>
            <OrderManagement />
          </Layout>
        </ProtectedRoute>
      } />

      {/* Default redirect */}
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      
      {/* 404 and unauthorized */}
      <Route path="/unauthorized" element={
        <div className="min-h-screen flex items-center justify-center">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-red-600">Unauthorized</h1>
            <p className="text-muted-foreground">You don't have permission to access this page.</p>
          </div>
        </div>
      } />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <SocketProvider>
          <Router>
            <div className="min-h-screen bg-background">
              <AppRoutes />
              <Toaster />
            </div>
          </Router>
        </SocketProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;