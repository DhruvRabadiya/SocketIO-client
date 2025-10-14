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
  markAsRead, // 1. Import the new API function
} from "../services/api";
import { getFcmToken, onForegroundMessage } from "../firebase/firebase";
import { toast } from "react-hot-toast";
import Avatar from "../components/Avatar";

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

  // ## THIS IS THE ONLY CHANGE: A new useEffect to listen for the service worker ##
  useEffect(() => {
    // 2. Create a broadcast channel with the same name as in the service worker.
    const channel = new BroadcastChannel("notification-actions");

    // 3. Define the function to handle incoming messages.
    const handleMessage = async (event) => {
      if (event.data && event.data.type === "mark-as-read") {
        try {
          // 4. When the correct message is received, call our authenticated API function.
          await markAsRead(event.data.conversationId);
          // Manually update the unread count in the UI for instant feedback
          clearUnreadCount(
            event.data.conversationId,
            !String(event.data.conversationId).includes("-")
          );
          toast.success("Chat marked as read.");
        } catch (error) {
          console.error("Failed to mark as read from notification:", error);
          toast.error("Failed to mark as read.");
        }
      }
    };

    // 5. Add the event listener.
    channel.addEventListener("message", handleMessage);

    // 6. Clean up the listener when the component unmounts.
    return () => {
      channel.removeEventListener("message", handleMessage);
      channel.close();
    };
  }, []); // The empty dependency array ensures this runs only once.
  // ## END OF CHANGE ##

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

      const newUserRegisteredHandler = (newUser) => {
        setUsers((prev) => sortChats([...prev, newUser]));
      };

      const addedToGroupHandler = ({ newGroup }) => {
        setGroups((prev) => sortChats([...prev, newGroup]));
        toast.success(`You've been added to group: ${newGroup.groupName}`);
      };

      const conversationReadHandler = ({ conversationId, readByUserId }) => {
        const isGroup = !String(conversationId).includes("-");
        if (isGroup) {
          setGroups((prev) =>
            prev.map((g) => {
              if (
                g._id === conversationId &&
                g.lastMessage?.readBy &&
                !g.lastMessage.readBy.includes(readByUserId)
              ) {
                const newLastMessage = {
                  ...g.lastMessage,
                  readBy: [...g.lastMessage.readBy, readByUserId],
                };
                return { ...g, lastMessage: newLastMessage };
              }
              return g;
            })
          );
        } else {
          const otherUserId = conversationId
            .split("-")
            .find((id) => id !== user.id);
          setUsers((prev) =>
            prev.map((u) => {
              if (
                u._id === otherUserId &&
                u.lastMessage?.readBy &&
                !u.lastMessage.readBy.includes(readByUserId)
              ) {
                const newLastMessage = {
                  ...u.lastMessage,
                  readBy: [...u.lastMessage.readBy, readByUserId],
                };
                return { ...u, lastMessage: newLastMessage };
              }
              return u;
            })
          );
        }
      };

      const groupRenamedHandler = ({ updatedGroup }) => {
        setGroups((prevGroups) =>
          prevGroups.map((group) =>
            group._id === updatedGroup._id
              ? {
                  ...group,
                  groupName: updatedGroup.groupName,
                  name: updatedGroup.groupName,
                }
              : group
          )
        );
      };

      socket.on("new_last_message", newLastMessageHandler);
      socket.on("new_user_registered", newUserRegisteredHandler);
      socket.on("added_to_group", addedToGroupHandler);
      socket.on("conversation_has_been_read", conversationReadHandler);
      socket.on("group_renamed", groupRenamedHandler);

      return () => {
        socket.off("new_last_message", newLastMessageHandler);
        socket.off("new_user_registered", newUserRegisteredHandler);
        socket.off("added_to_group", addedToGroupHandler);
        socket.off("conversation_has_been_read", conversationReadHandler);
        socket.off("group_renamed", groupRenamedHandler);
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
        const currentToken = fcmTokenRef.current;
        const newFcmToken = await getFcmToken();
        if (newFcmToken && newFcmToken !== currentToken) {
          await saveFcmToken(newFcmToken, currentToken);
          fcmTokenRef.current = newFcmToken;
        }
      };
      setupNotifications();

      onForegroundMessage().then((payload) => {
        const currentPath = location.pathname;
        const activeChatId = currentPath.substring(
          currentPath.lastIndexOf("/") + 1
        );
        const isGroup = payload.data.type === "group";
        const incomingChatId = isGroup
          ? payload.data.conversationId
          : payload.data.senderId;
        if (activeChatId !== incomingChatId) {
          toast.custom(
            (t) => (
              <div
                onClick={() => {
                  navigate(
                    isGroup
                      ? `/group/${incomingChatId}`
                      : `/chat/${incomingChatId}`
                  );
                  toast.dismiss(t.id);
                }}
                className={`${
                  t.visible ? "animate-enter" : "animate-leave"
                } flex w-full max-w-sm cursor-pointer rounded-xl bg-white p-4 shadow-lg ring-1 ring-black ring-opacity-5`}
              >
                <div className="flex w-full items-start gap-3">
                  <div className="shrink-0">
                    <Avatar username={payload.data.title} />
                  </div>
                  <div className="flex-1 overflow-hidden">
                    <p className="truncate text-base font-medium text-gray-900">
                      {payload.data.title}
                    </p>
                    <p className="truncate text-sm text-gray-500">
                      {payload.data.body}
                    </p>
                  </div>
                </div>
              </div>
            ),
            { duration: 2000 }
          );
        }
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
  }, [token, navigate, location.pathname]);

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
