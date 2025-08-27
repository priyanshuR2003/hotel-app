import React, { createContext, useContext, useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { toast } from '@/hooks/use-toast';

interface SocketContextType {
  socket: Socket | null;
  isConnected: boolean;
}

const SocketContext = createContext<SocketContextType | undefined>(undefined);

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const { user, token } = useAuth();

  useEffect(() => {
    if (token && user) {
      const newSocket = io(import.meta.env.VITE_API_URL || 'http://localhost:3000', {
        auth: { token },
      });

      newSocket.on('connect', () => {
        setIsConnected(true);
        console.log('Connected to server');
      });

      newSocket.on('disconnect', () => {
        setIsConnected(false);
        console.log('Disconnected from server');
      });

      // Listen for order events
      newSocket.on('order:placed', (order) => {
        if (user.role === 'owner') {
          toast({
            title: "New Order Received!",
            description: `Order #${order.id} from Table ${order.tableNumber}`,
          });
        }
      });

      newSocket.on('order:accepted', (order) => {
        toast({
          title: "Order Accepted!",
          description: `Your order #${order.id} has been accepted`,
          variant: "default",
        });
      });

      newSocket.on('order:rejected', (order) => {
        toast({
          title: "Order Rejected",
          description: order.rejectReason || "Your order has been rejected",
          variant: "destructive",
        });
      });

      newSocket.on('order:status', (order) => {
        const statusMessages = {
          in_kitchen: "Your order is being prepared",
          ready: "Your order is ready for pickup!",
          served: "Your order has been served"
        };
        
        toast({
          title: "Order Update",
          description: statusMessages[order.status as keyof typeof statusMessages],
        });
      });

      setSocket(newSocket);

      return () => {
        newSocket.close();
        setSocket(null);
        setIsConnected(false);
      };
    }
  }, [token, user]);

  return (
    <SocketContext.Provider value={{ socket, isConnected }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const context = useContext(SocketContext);
  if (context === undefined) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return context;
}