import React, {
  createContext,
  useState,
  useContext,
  useEffect,
  useRef,
  useCallback,
} from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { jwtDecode } from "jwt-decode";
import { io } from "socket.io-client";
import {
  loginUser,
  registerUser,
  getUserGroups,
  saveFcmToken,
  removeFcmToken,
  getAllUsers,
} from "../services/api";
import { getFcmToken, onForegroundMessage } from "../firebase/firebase";
import { toast } from "react-hot-toast";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

const sortChats = (chats) => {
  return [...chats].sort((a, b) => {
    const dateA = a.lastMessage ? new Date(a.lastMessage.addedAt) : 0;
    const dateB = b.lastMessage ? new Date(b.lastMessage.addedAt) : 0;
    return dateB - dateA;
  });
};

const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(localStorage.getItem("token"));
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [socket, setSocket] = useState(null);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [users, setUsers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [isChatListLoading, setIsChatListLoading] = useState(true);
  const navigate = useNavigate();
  const location = useLocation();
  const fcmTokenRef = useRef(null);

  useEffect(() => {
    const fetchData = async () => {
      setIsChatListLoading(true);
      try {
        const [usersResponse, groupsResponse] = await Promise.all([
          getAllUsers(),
          getUserGroups(),
        ]);
        setUsers(sortChats(usersResponse.data.getAllusers));
        setGroups(sortChats(groupsResponse.data.groups));
      } catch (error) {
        toast.error("Could not fetch contacts.");
      } finally {
        setIsChatListLoading(false);
      }
    };
    if (user?.id) {
      fetchData();
    }
  }, [user]);

  useEffect(() => {
    if (socket && user) {
      // Ensure user is available
      const newLastMessageHandler = ({ conversationId, message }) => {
        const currentChatId = location.pathname.split("/").pop();
        const isGroup = !conversationId.includes("-");

        if (isGroup) {
          setGroups((prev) => {
            const groupIndex = prev.findIndex((g) => g._id === conversationId);
            if (groupIndex !== -1) {
              const updated = [...prev];
              const itemToUpdate = { ...updated[groupIndex] };
              itemToUpdate.lastMessage = message;
              if (conversationId !== currentChatId) {
                itemToUpdate.unreadCount = (itemToUpdate.unreadCount || 0) + 1;
              }
              updated[groupIndex] = itemToUpdate;
              return sortChats(updated);
            }
            return prev;
          });
        } else {
          setUsers((prev) => {
            const recipientId = conversationId
              .split("-")
              .find((id) => id !== user.id);
            const userIndex = prev.findIndex((u) => u._id === recipientId);
            if (userIndex !== -1) {
              const updated = [...prev];
              const itemToUpdate = { ...updated[userIndex] };
              itemToUpdate.lastMessage = message;
              if (recipientId !== currentChatId) {
                itemToUpdate.unreadCount = (itemToUpdate.unreadCount || 0) + 1;
              }
              updated[userIndex] = itemToUpdate;
              return sortChats(updated);
            }
            return prev;
          });
        }
      };

      socket.on("new_last_message", newLastMessageHandler);
      return () => {
        socket.off("new_last_message", newLastMessageHandler);
      };
    }
  }, [socket, user, location.pathname]);

  useEffect(() => {
    if (token) {
      const newSocket = io(import.meta.env.VITE_BACKEND_URL, {
        auth: { token },
      });
      setSocket(newSocket);
      newSocket.on("online_users", (userIds) => setOnlineUsers(userIds));

      const setupNotifications = async () => {
        const currentToken = fcmTokenRef.current; // Get the old token
        const newFcmToken = await getFcmToken(); // Get the new token

        if (newFcmToken && newFcmToken !== currentToken) {
          await saveFcmToken(newFcmToken, currentToken);
          fcmTokenRef.current = newFcmToken; // Store the new token
        }
      };
      setupNotifications();
      onForegroundMessage().then((payload) => {
  toast.custom(
    (t) => (
      <div
              className={`${
                t.visible ? "animate-enter" : "animate-leave"
              } max-w-md w-full bg-white shadow-lg rounded-lg pointer-events-auto flex ring-1 ring-black ring-opacity-5`}
        onClick={() => {
          navigate(
            payload.data.type === "group"
              ? `/group/${payload.data.conversationId}`
              : `/chat/${payload.data.senderId}`
          );
          toast.dismiss(t.id);
        }}
      >
        <div className="flex-1 w-0 p-4">
          <div className="flex items-start">
            <div className="ml-3 flex-1">
              {/* Read from payload.data instead of payload.notification */}
              <p className="text-sm font-medium text-gray-900">
                {payload.data.title}
              </p>
              <p className="mt-1 text-sm text-gray-500">
                {payload.data.body}
              </p>
            </div>
          </div>
        </div>
      </div>
    ),
    { duration: 5000 }
  );
      });

      try {
        const decodedToken = jwtDecode(token);
        setUser({
          id: decodedToken.id || decodedToken._id,
          username: decodedToken.username,
        });
      } catch (error) {
        localStorage.removeItem("token");
        setToken(null);
      } finally {
        setLoading(false);
      }
      return () => {
        newSocket.disconnect();
      };
    } else {
      setUser(null);
      setSocket(null);
      setOnlineUsers([]);
      setUsers([]);
      setGroups([]);
      setLoading(false);
    }
  }, [token, navigate]);

  const login = async (credentials) => {
    const { data } = await loginUser(credentials);
    localStorage.setItem("token", data.token);
    setToken(data.token);
  };

  const logout = async () => {
    try {
      const fcmToken = await getFcmToken();
      if (fcmToken) {
        await removeFcmToken(fcmToken);
      }
    } catch (error) {
      console.error("Failed to remove FCM token on logout.", error);
    } finally {
      localStorage.removeItem("token");
      setToken(null);
    }
  };

  const register = (userData) => registerUser(userData);

  const clearUnreadCount = useCallback((conversationId, isGroup) => {
    if (isGroup) {
      setGroups((prev) =>
        prev.map((g) =>
          g._id === conversationId ? { ...g, unreadCount: 0 } : g
        )
      );
    } else {
      setUsers((prev) =>
        prev.map((u) =>
          u._id === conversationId ? { ...u, unreadCount: 0 } : u
        )
      );
    }
  }, []);

  // FIX: This function now correctly handles getting a function OR a value.
  const updateGroups = useCallback((updater) => {
    if (typeof updater === "function") {
      setGroups((prev) => sortChats(updater(prev)));
    } else {
      setGroups(sortChats(updater));
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        socket,
        onlineUsers,
        users,
        groups,
        isChatListLoading,
        updateGroups,
        clearUnreadCount,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
export default AuthProvider;
