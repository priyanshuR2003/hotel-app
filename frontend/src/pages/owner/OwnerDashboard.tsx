import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { 
  Store, 
  Table as TableIcon, 
  Menu as MenuIcon, 
  ShoppingCart, 
  Clock, 
  CheckCircle, 
  AlertCircle,
  TrendingUp,
  Eye,
  Bell
} from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface DashboardData {
  restaurant: {
    name: string;
    status: string;
    numberOfTables: number;
  };
  stats: {
    totalTables: number;
    totalMenuItems: number;
    todayOrders: number;
    pendingOrders: number;
    todayRevenue: number;
  };
  recentOrders: Array<{
    _id: string;
    tableId: string;
    status: string;
    totalAmount: number;
    createdAt: string;
    items: Array<{ name: string; qty: number }>;
  }>;
}

export function OwnerDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    try {
      // Simulated data - replace with actual API calls
      const simulatedData: DashboardData = {
        restaurant: {
          name: "Delicious Bites",
          status: "approved",
          numberOfTables: 15,
        },
        stats: {
          totalTables: 15,
          totalMenuItems: 45,
          todayOrders: 28,
          pendingOrders: 5,
          todayRevenue: 8750,
        },
        recentOrders: [
          {
            _id: "1",
            tableId: "Table 5",
            status: "pending",
            totalAmount: 450,
            createdAt: new Date().toISOString(),
            items: [
              { name: "Margherita Pizza", qty: 1 },
              { name: "Caesar Salad", qty: 2 },
            ],
          },
          {
            _id: "2",
            tableId: "Table 3",
            status: "in_kitchen",
            totalAmount: 320,
            createdAt: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
            items: [
              { name: "Butter Chicken", qty: 1 },
              { name: "Naan", qty: 2 },
            ],
          },
          {
            _id: "3",
            tableId: "Table 8",
            status: "ready",
            totalAmount: 280,
            createdAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
            items: [
              { name: "Fish Curry", qty: 1 },
              { name: "Rice", qty: 1 },
            ],
          },
        ],
      };
      
      setData(simulatedData);
    } catch (error) {
      console.error('Error fetching dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading || !data) {
    return <div>Loading...</div>;
  }

  const getStatusBadge = (status: string) => {
    const statusConfig = {
      pending: { variant: 'secondary' as const, icon: Clock, text: 'Pending' },
      in_kitchen: { variant: 'default' as const, icon: AlertCircle, text: 'In Kitchen' },
      ready: { variant: 'outline' as const, icon: CheckCircle, text: 'Ready' },
      served: { variant: 'outline' as const, icon: CheckCircle, text: 'Served' },
    };

    const config = statusConfig[status as keyof typeof statusConfig] || statusConfig.pending;
    const Icon = config.icon;

    return (
      <Badge variant={config.variant}>
        <Icon className="h-3 w-3 mr-1" />
        {config.text}
      </Badge>
    );
  };

  const statCards = [
    {
      title: 'Total Tables',
      value: data.stats.totalTables,
      icon: TableIcon,
      color: 'text-blue-600',
      bgColor: 'bg-blue-50',
    },
    {
      title: 'Menu Items',
      value: data.stats.totalMenuItems,
      icon: MenuIcon,
      color: 'text-emerald-600',
      bgColor: 'bg-emerald-50',
    },
    {
      title: 'Today\'s Orders',
      value: data.stats.todayOrders,
      icon: ShoppingCart,
      color: 'text-purple-600',
      bgColor: 'bg-purple-50',
    },
    {
      title: 'Pending Orders',
      value: data.stats.pendingOrders,
      icon: Bell,
      color: 'text-amber-600',
      bgColor: 'bg-amber-50',
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            Welcome back!
          </h1>
          <p className="text-muted-foreground">
            Here's what's happening at {data.restaurant.name} today
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Badge variant="outline" className="text-sm">
            <Store className="h-3 w-3 mr-1" />
            {data.restaurant.status}
          </Badge>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {statCards.map((stat, index) => (
          <Card key={index} className="hover:shadow-md transition-shadow">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                {stat.title}
              </CardTitle>
              <div className={`p-2 rounded-full ${stat.bgColor}`}>
                <stat.icon className={`h-4 w-4 ${stat.color}`} />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stat.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Revenue Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-emerald-600" />
            Today's Revenue
          </CardTitle>
          <CardDescription>
            Total revenue generated today
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-3xl font-bold text-emerald-600">
            ₹{data.stats.todayRevenue.toLocaleString()}
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            +15% from yesterday
          </p>
        </CardContent>
      </Card>

      {/* Recent Orders */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Recent Orders</CardTitle>
              <CardDescription>
                Latest orders from your restaurant
              </CardDescription>
            </div>
            <Button variant="outline" size="sm">
              <Eye className="h-4 w-4 mr-2" />
              View All
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Table</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Time</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.recentOrders.map((order) => (
                <TableRow key={order._id}>
                  <TableCell className="font-medium">
                    {order.tableId}
                  </TableCell>
                  <TableCell>
                    <div className="text-sm">
                      {order.items.map((item, idx) => (
                        <div key={idx}>
                          {item.name} × {item.qty}
                        </div>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    {getStatusBadge(order.status)}
                  </TableCell>
                  <TableCell>₹{order.totalAmount}</TableCell>
                  <TableCell>
                    {new Date(order.createdAt).toLocaleTimeString()}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}