import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { 
  CheckCircle, 
  XCircle, 
  Clock, 
  ChefHat, 
  Bell, 
  Utensils,
  Eye,
  MoreHorizontal,
  AlertCircle
} from 'lucide-react';
import { api } from '@/lib/api';
import { toast } from '@/hooks/use-toast';
import { useSocket } from '@/contexts/SocketContext';

interface Order {
  _id: string;
  restaurantId: string;
  tableId: {
    name: string;
  };
  items: Array<{
    menuItemId: string;
    name: string;
    price: number;
    qty: number;
  }>;
  totalAmount: number;
  status: 'pending' | 'accepted' | 'rejected' | 'in_kitchen' | 'ready' | 'served';
  rejectReason?: string;
  createdAt: string;
  updatedAt: string;
}

export function OrderManagement() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const { socket } = useSocket();

  useEffect(() => {
    fetchOrders();
  }, []);

  useEffect(() => {
    if (socket) {
      socket.on('order:placed', (newOrder: Order) => {
        setOrders(prev => [newOrder, ...prev]);
        toast({
          title: "New Order Received!",
          description: `Order from ${newOrder.tableId.name}`,
        });
      });

      return () => {
        socket.off('order:placed');
      };
    }
  }, [socket]);

  const fetchOrders = async () => {
    try {
      const response = await api.get('/orders');
      setOrders(response.data);
    } catch (error) {
      console.error('Error fetching orders:', error);
      toast({
        title: "Error",
        description: "Failed to fetch orders",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptOrder = async (orderId: string) => {
    try {
      await api.patch(`/orders/${orderId}/accept`);
      toast({
        title: "Success",
        description: "Order accepted successfully",
      });
      fetchOrders();
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to accept order",
        variant: "destructive",
      });
    }
  };

  const handleRejectOrder = async (orderId: string, reason: string) => {
    try {
      await api.patch(`/orders/${orderId}/reject`, { reason });
      toast({
        title: "Success",
        description: "Order rejected",
      });
      fetchOrders();
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to reject order",
        variant: "destructive",
      });
    }
  };

  const handleStatusUpdate = async (orderId: string, newStatus: string) => {
    try {
      await api.patch(`/orders/${orderId}/status`, { status: newStatus });
      toast({
        title: "Success",
        description: `Order status updated to ${newStatus}`,
      });
      fetchOrders();
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to update order status",
        variant: "destructive",
      });
    }
  };

  const getStatusBadge = (status: string) => {
    const statusConfig = {
      pending: { variant: 'secondary' as const, icon: Clock, text: 'Pending', color: 'text-amber-600' },
      accepted: { variant: 'default' as const, icon: CheckCircle, text: 'Accepted', color: 'text-blue-600' },
      rejected: { variant: 'destructive' as const, icon: XCircle, text: 'Rejected', color: 'text-red-600' },
      in_kitchen: { variant: 'default' as const, icon: ChefHat, text: 'In Kitchen', color: 'text-orange-600' },
      ready: { variant: 'outline' as const, icon: Bell, text: 'Ready', color: 'text-green-600' },
      served: { variant: 'outline' as const, icon: Utensils, text: 'Served', color: 'text-gray-600' },
    };

    const config = statusConfig[status as keyof typeof statusConfig] || statusConfig.pending;
    const Icon = config.icon;

    return (
      <Badge variant={config.variant} className="flex items-center gap-1">
        <Icon className="h-3 w-3" />
        {config.text}
      </Badge>
    );
  };

  const getNextStatusActions = (currentStatus: string) => {
    switch (currentStatus) {
      case 'pending':
        return [
          { status: 'accepted', label: 'Accept Order', icon: CheckCircle },
          { status: 'rejected', label: 'Reject Order', icon: XCircle, variant: 'destructive' },
        ];
      case 'accepted':
        return [
          { status: 'in_kitchen', label: 'Start Cooking', icon: ChefHat },
        ];
      case 'in_kitchen':
        return [
          { status: 'ready', label: 'Mark Ready', icon: Bell },
        ];
      case 'ready':
        return [
          { status: 'served', label: 'Mark Served', icon: Utensils },
        ];
      default:
        return [];
    }
  };

  const filteredOrders = orders.filter(order => 
    statusFilter === 'all' || order.status === statusFilter
  );

  const stats = {
    total: orders.length,
    pending: orders.filter(o => o.status === 'pending').length,
    inKitchen: orders.filter(o => o.status === 'in_kitchen').length,
    ready: orders.filter(o => o.status === 'ready').length,
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Order Management</h1>
          <p className="text-muted-foreground">
            Manage incoming orders and track their progress
          </p>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Orders</CardTitle>
            <Bell className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total}</div>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending</CardTitle>
            <AlertCircle className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-600">{stats.pending}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">In Kitchen</CardTitle>
            <ChefHat className="h-4 w-4 text-orange-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">{stats.inKitchen}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Ready</CardTitle>
            <Bell className="h-4 w-4 text-green-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">{stats.ready}</div>
          </CardContent>
        </Card>
      </div>

      {/* Orders Table */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Recent Orders</CardTitle>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  Filter: {statusFilter === 'all' ? 'All Orders' : statusFilter}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onClick={() => setStatusFilter('all')}>
                  All Orders
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setStatusFilter('pending')}>
                  Pending
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setStatusFilter('accepted')}>
                  Accepted
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setStatusFilter('in_kitchen')}>
                  In Kitchen
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setStatusFilter('ready')}>
                  Ready
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setStatusFilter('served')}>
                  Served
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Order #</TableHead>
                <TableHead>Table</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Time</TableHead>
                <TableHead className="w-[100px]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredOrders.map((order) => (
                <TableRow key={order._id}>
                  <TableCell className="font-mono text-sm">
                    #{order._id.slice(-6)}
                  </TableCell>
                  <TableCell className="font-medium">
                    {order.tableId.name}
                  </TableCell>
                  <TableCell>
                    <div className="text-sm">
                      {order.items.slice(0, 2).map((item, idx) => (
                        <div key={idx}>
                          {item.name} × {item.qty}
                        </div>
                      ))}
                      {order.items.length > 2 && (
                        <div className="text-muted-foreground">
                          +{order.items.length - 2} more items
                        </div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>₹{order.totalAmount}</TableCell>
                  <TableCell>{getStatusBadge(order.status)}</TableCell>
                  <TableCell>
                    <div className="text-sm">
                      {new Date(order.createdAt).toLocaleTimeString()}
                    </div>
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setSelectedOrder(order)}>
                          <Eye className="mr-2 h-4 w-4" />
                          View Details
                        </DropdownMenuItem>
                        {getNextStatusActions(order.status).map((action) => (
                          <DropdownMenuItem
                            key={action.status}
                            onClick={() => {
                              if (action.status === 'rejected') {
                                const reason = prompt('Reason for rejection:');
                                if (reason) {
                                  handleRejectOrder(order._id, reason);
                                }
                              } else if (action.status === 'accepted') {
                                handleAcceptOrder(order._id);
                              } else {
                                handleStatusUpdate(order._id, action.status);
                              }
                            }}
                            className={action.variant === 'destructive' ? 'text-red-600' : ''}
                          >
                            <action.icon className="mr-2 h-4 w-4" />
                            {action.label}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Order Details Dialog */}
      <Dialog open={!!selectedOrder} onOpenChange={() => setSelectedOrder(null)}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>
              Order #{selectedOrder?._id.slice(-6)} - {selectedOrder?.tableId.name}
            </DialogTitle>
            <DialogDescription>
              Order details and items
            </DialogDescription>
          </DialogHeader>
          {selectedOrder && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-medium">Status:</span>
                {getStatusBadge(selectedOrder.status)}
              </div>
              
              <div className="space-y-2">
                <span className="font-medium">Items:</span>
                {selectedOrder.items.map((item, idx) => (
                  <div key={idx} className="flex justify-between items-center p-2 bg-muted rounded">
                    <span>{item.name} × {item.qty}</span>
                    <span>₹{(item.price * item.qty).toFixed(2)}</span>
                  </div>
                ))}
              </div>

              <div className="flex justify-between items-center pt-2 border-t">
                <span className="font-semibold">Total:</span>
                <span className="font-semibold">₹{selectedOrder.totalAmount}</span>
              </div>

              <div className="text-sm text-muted-foreground">
                Ordered at: {new Date(selectedOrder.createdAt).toLocaleString()}
              </div>

              {selectedOrder.rejectReason && (
                <div className="p-3 bg-red-50 border border-red-200 rounded">
                  <span className="font-medium text-red-800">Rejection Reason:</span>
                  <p className="text-red-700 mt-1">{selectedOrder.rejectReason}</p>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}