import React, { useEffect, useState, useRef, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  getUserById,
  getChatHistory,
  deleteMessage,
  editMessage,
  createMessage,
  getGroupById,
  renameGroup,
  leaveGroup,
  addUserToGroup,
  uploadFiles,
} from "../services/api";
import { toast } from "react-hot-toast";
import {
  FaTrash,
  FaPaperPlane,
  FaEdit,
  FaUserPlus,
  FaUserMinus,
  FaPen,
  FaFileAlt,
} from "react-icons/fa";
import Spinner from "../components/Spinner";
import Avatar from "../components/Avatar";
import AddMemberModal from "../components/AddMemberModal";
import TypingIndicator from "../components/TypingIndicator";
import TextareaAutosize from "react-textarea-autosize";
import ChatHeader from "../components/ChatHeader";
import MessageStatusIcon from "../components/MessageStatusIcon";
import AttachmentMenu from "../components/AttachmentMenu";
import UploadProgress from "../components/UploadProgress";

const IMAGE_MAX_SIZE = 10 * 1024 * 1024; // 10MB
const VIDEO_MAX_SIZE = 100 * 1024 * 1024; // 100MB

const ChatPage = () => {
  const { userId: recipientId, groupId } = useParams();
  const {
    user: currentUser,
    socket,
    onlineUsers,
    updateGroups,
    clearUnreadCount,
  } = useAuth();
  const [chatPartner, setChatPartner] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [newMessage, setNewMessage] = useState("");
  const [selectedMessage, setSelectedMessage] = useState(null);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [editingMessage, setEditingMessage] = useState(null);
  const [editText, setEditText] = useState("");
  const [isAddMemberModalOpen, setIsAddMemberModalOpen] = useState(false);
  const [typingUsers, setTypingUsers] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMoreMessages, setHasMoreMessages] = useState(true);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const [uploads, setUploads] = useState({});
  const messageContainerRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const isPaginating = useRef(false);
  const chatEndRef = useRef(null);
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const isGroupChat = !!groupId;

  useEffect(() => {
    const fetchChatPartnerDetails = async () => {
      try {
        let partnerData = null;
        if (isGroupChat) {
          const response = await getGroupById(groupId);
          if (response.data?.group) {
            partnerData = {
              ...response.data.group,
              name: response.data.group.groupName,
            };
          }
        } else {
          const response = await getUserById(recipientId);
          if (response.data?.user?.[0]) {
            partnerData = {
              ...response.data.user[0],
              name: response.data.user[0].username,
            };
          }
        }
        setChatPartner(partnerData);
        if (partnerData) {
          clearUnreadCount(partnerData._id, isGroupChat);
        }
      } catch (error) {
        toast.error("Chat not found.");
        navigate("/");
      }
    };

    setMessages([]);
    setLoadingHistory(true);
    setChatPartner(null);
    setNewMessage("");
    setEditingMessage(null);
    setTypingUsers([]);
    setPage(1);
    setHasMoreMessages(true);

    fetchChatPartnerDetails();
  }, [recipientId, groupId, navigate, clearUnreadCount, isGroupChat]);

  useEffect(() => {
    if (!currentUser?.id || !chatPartner?._id) return;

    const fetchInitialHistory = async () => {
      setLoadingHistory(true);
      isPaginating.current = true;
      try {
        const idToFetch = isGroupChat
          ? chatPartner._id
          : [currentUser.id, chatPartner._id].sort().join("-");
        const response = await getChatHistory(idToFetch, isGroupChat, 1);
        setMessages(response.data.data.reverse());
        setHasMoreMessages(
          response.data.pagination.currentPage <
            response.data.pagination.totalPages
        );
        setPage(1);
      } catch (error) {
        console.error("Failed to fetch chat history", error);
      } finally {
        setLoadingHistory(false);
        setTimeout(() => {
          isPaginating.current = false;
          if (messageContainerRef.current) {
            messageContainerRef.current.scrollTop =
              messageContainerRef.current.scrollHeight;
          }
        }, 50);
      }
    };
    fetchInitialHistory();
  }, [currentUser, chatPartner, isGroupChat]);

  useEffect(() => {
    if (!socket || !chatPartner) return;

    const roomName = isGroupChat
      ? chatPartner._id
      : [currentUser.id, chatPartner._id].sort().join("-");
    socket.emit("join_private_chat", { roomName, isGroupChat });

    const privateMessageHandler = (message) => {
      if (message.senderId === currentUser.id) return;
      const isForThisGroupChat =
        isGroupChat && message.conversationId === chatPartner._id;
      const isForThisDmChat =
        !isGroupChat && message.senderId === chatPartner._id;
      if (isForThisGroupChat || isForThisDmChat) {
        setMessages((prev) => [...prev, message]);
        socket.emit("message_delivered", {
          messageId: message._id,
          userId: currentUser.id,
        });
      }
    };

    const deletedHandler = ({ messageId }) =>
      setMessages((prev) =>
        prev.map((msg) =>
          msg._id === messageId ? { ...msg, text: null, isDeleted: true } : msg
        )
      );
    const editedHandler = ({ messageId, newText }) =>
      setMessages((prev) =>
        prev.map((msg) =>
          msg._id === messageId
            ? { ...msg, text: newText, isEdited: true }
            : msg
        )
      );
    const typingHandler = ({ username }) =>
      setTypingUsers((prev) => [...new Set([...prev, username])]);
    const stopTypingHandler = ({ username }) =>
      setTypingUsers((prev) => prev.filter((u) => u !== username));
    const statusUpdateHandler = (updatedMessage) =>
      setMessages((prev) =>
        prev.map((msg) =>
          msg._id === updatedMessage._id ? updatedMessage : msg
        )
      );
    const conversationReadHandler = ({ conversationId, readByUserId }) => {
      if (roomName === conversationId) {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.readBy && !msg.readBy.includes(readByUserId)
              ? { ...msg, readBy: [...msg.readBy, readByUserId] }
              : msg
          )
        );
      }
    };
    const groupRenamedHandler = ({ updatedGroup, newMessage }) => {
      if (isGroupChat && chatPartner?._id === updatedGroup._id) {
        setChatPartner((prev) => ({
          ...prev,
          name: updatedGroup.groupName,
          groupName: updatedGroup.groupName,
        }));
        setMessages((prev) => [...prev, newMessage]);
      }
    };
    const memberChangeHandler = ({ updatedGroup, newMessage }) => {
      if (isGroupChat && chatPartner?._id === updatedGroup._id) {
        setChatPartner((prev) => ({
          ...prev,
          participants: updatedGroup.participants,
        }));
        setMessages((prev) => [...prev, newMessage]);
      }
    };

    socket.on("private_message", privateMessageHandler);
    socket.on("message_deleted", deletedHandler);
    socket.on("message_edited", editedHandler);
    socket.on("user_is_typing", typingHandler);
    socket.on("user_stopped_typing", stopTypingHandler);
    socket.on("message_status_update", statusUpdateHandler);
    socket.on("conversation_has_been_read", conversationReadHandler);
    socket.on("group_renamed", groupRenamedHandler);
    socket.on("member_left", memberChangeHandler);
    socket.on("members_added", memberChangeHandler);

    return () => {
      socket.emit("leave_room", { roomName });
      socket.off("private_message", privateMessageHandler);
      socket.off("message_deleted", deletedHandler);
      socket.off("message_edited", editedHandler);
      socket.off("user_is_typing", typingHandler);
      socket.off("user_stopped_typing", stopTypingHandler);
      socket.off("message_status_update", statusUpdateHandler);
      socket.off("conversation_has_been_read", conversationReadHandler);
      socket.off("group_renamed", groupRenamedHandler);
      socket.off("member_left", memberChangeHandler);
      socket.off("members_added", memberChangeHandler);
    };
  }, [socket, chatPartner, isGroupChat, currentUser]);

  const readMessagesInView = useCallback(() => {
    if (socket && chatPartner) {
      clearUnreadCount(chatPartner._id, isGroupChat);
      const unreadMessages = messages.filter(
        (msg) =>
          msg.senderId !== currentUser.id &&
          msg.readBy &&
          !msg.readBy.includes(currentUser.id)
      );
      if (unreadMessages.length > 0) {
        const roomNameForEmit = isGroupChat
          ? chatPartner._id
          : [currentUser.id, chatPartner._id].sort().join("-");
        socket.emit("messages_read", {
          conversationId: roomNameForEmit,
          userId: currentUser.id,
        });
        setMessages((prev) =>
          prev.map((msg) =>
            unreadMessages.find((unread) => unread._id === msg._id)
              ? { ...msg, readBy: [...msg.readBy, currentUser.id] }
              : msg
          )
        );
      }
    }
  }, [
    socket,
    chatPartner,
    messages,
    currentUser,
    isGroupChat,
    clearUnreadCount,
  ]);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            readMessagesInView();
          }
        });
      },
      { threshold: 0.1 }
    );
    const container = chatEndRef.current;
    if (container) {
      observer.observe(container);
    }
    return () => {
      if (container) {
        observer.unobserve(container);
      }
    };
  }, [readMessagesInView]);

  useEffect(() => {
    if (isPaginating.current) return;
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, typingUsers]);

  const handleNewMessageChange = (e) => {
    setNewMessage(e.target.value);
    if (!socket || !chatPartner) return;
    const roomName = isGroupChat
      ? chatPartner._id
      : [currentUser.id, chatPartner._id].sort().join("-");
    if (typingTimeoutRef.current === null) {
      socket.emit("start_typing", { roomName });
    } else {
      clearTimeout(typingTimeoutRef.current);
    }
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit("stop_typing", { roomName });
      typingTimeoutRef.current = null;
    }, 1500);
  };

  const loadMoreMessages = async () => {
    if (isFetchingMore || !hasMoreMessages) return;
    isPaginating.current = true;
    const container = messageContainerRef.current;
    const oldScrollHeight = container.scrollHeight;
    setIsFetchingMore(true);
    const nextPage = page + 1;
    try {
      const idToFetch = isGroupChat
        ? chatPartner._id
        : [currentUser.id, chatPartner._id].sort().join("-");
      const response = await getChatHistory(idToFetch, isGroupChat, nextPage);
      const newMessages = response.data.data.reverse();

      setMessages((prev) => {
        const existingMessageIds = new Set(prev.map((msg) => msg._id));
        const uniqueNewMessages = newMessages.filter(
          (msg) => !existingMessageIds.has(msg._id)
        );
        return [...uniqueNewMessages, ...prev];
      });

      setPage(nextPage);
      setHasMoreMessages(
        response.data.pagination.currentPage <
          response.data.pagination.totalPages
      );
      requestAnimationFrame(() => {
        container.scrollTop = container.scrollHeight - oldScrollHeight;
      });
    } catch (error) {
      toast.error("Failed to load older messages.");
    } finally {
      setIsFetchingMore(false);
      setTimeout(() => {
        isPaginating.current = false;
      }, 100);
    }
  };

  const handleScroll = () => {
    if (messageContainerRef.current?.scrollTop === 0) loadMoreMessages();
  };

  const sendChatMessage = async (payload) => {
    if (!socket || !chatPartner) return;
    const roomName = isGroupChat
      ? chatPartner._id
      : [currentUser.id, chatPartner._id].sort().join("-");
    const tempId = payload.tempId || `${Date.now()}-${Math.random()}`;

    const messageData = {
      senderId: currentUser.id,
      senderUsername: currentUser.username,
      roomName,
      tempId,
      isGroupChat,
      ...payload,
    };

    const optimisticMessage = {
      ...messageData,
      _id: tempId,
      deliveredTo: [currentUser.id],
      readBy: [currentUser.id],
      addedAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticMessage]);

    try {
      const response = await createMessage(messageData);
      const savedMessage = response.data.savedMessage;
      setMessages((prev) =>
        prev.map((msg) => (msg._id === tempId ? savedMessage : msg))
      );
      socket.emit("send_private_message", { ...savedMessage, roomName });
    } catch (error) {
      toast.error("Failed to send message.");
      setMessages((prev) => prev.filter((msg) => msg._id !== tempId));
    }
  };

  const handleSend = async () => {
    if (!newMessage.trim()) return;
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    const roomName = isGroupChat
      ? chatPartner._id
      : [currentUser.id, chatPartner._id].sort().join("-");
    socket.emit("stop_typing", { roomName });
    sendChatMessage({ text: newMessage, messageType: "text" });
    setNewMessage("");
  };

  const handleAttachmentOptionSelect = (option) => {
    if (fileInputRef.current) {
      if (option === "image") {
        fileInputRef.current.accept = "image/*";
      } else if (option === "video") {
        fileInputRef.current.accept = "video/*";
      } else {
        fileInputRef.current.accept = "*/*";
      }
      fileInputRef.current.click();
    }
  };

  const handleFileSelect = async (event) => {
    const files = Array.from(event.target.files);
    if (!files.length) return;
    if (files.length > 10) {
      toast.error("You can only select a maximum of 10 files at a time.");
      event.target.value = null; 
      return;
    }
    const validFiles = files.filter((file) => {
      if (file.type.startsWith("image/") && file.size > IMAGE_MAX_SIZE) {
        toast.error(`${file.name} is too large. Image limit is 10MB.`);
        return false;
      }
      if (file.type.startsWith("video/") && file.size > VIDEO_MAX_SIZE) {
        toast.error(`${file.name} is too large. Video limit is 100MB.`);
        return false;
      }
      return true;
    });

    if (validFiles.length === 0) return;

    const formData = new FormData();
    const tempUploads = {};

    validFiles.forEach((file) => {
      formData.append("files", file);
      const tempId = `upload-${Date.now()}-${Math.random()}`;
      tempUploads[tempId] = { name: file.name, percentage: 0 };
    });

    setUploads(tempUploads);

    try {
      const response = await uploadFiles(formData, (percent) => {
        setUploads((prev) => {
          const newUploads = { ...prev };
          Object.keys(newUploads).forEach((key) => {
            newUploads[key].percentage = percent;
          });
          return newUploads;
        });
      });

      response.data.files.forEach((file) => {
        const messageType = file.fileType.startsWith("image")
          ? "image"
          : file.fileType.startsWith("video")
          ? "video"
          : "file";
        sendChatMessage({
          fileUrl: file.fileUrl,
          fileName: file.fileName,
          messageType,
        });
      });
    } catch (error) {
      toast.error("File upload failed. Please try again.");
    } finally {
      setUploads({});
      event.target.value = null;
    }
  };

  const handleOpenConfirmModal = (e, message) => {
    e.stopPropagation();
    setSelectedMessage(message);
    setIsConfirmModalOpen(true);
  };
  const handleCloseConfirmModal = () => {
    setIsConfirmModalOpen(false);
    setSelectedMessage(null);
  };

  const handleConfirmDelete = async () => {
    if (!selectedMessage || !socket || !chatPartner) return;
    const roomName = isGroupChat
      ? chatPartner._id
      : [currentUser.id, chatPartner._id].sort().join("-");
    const messageId = selectedMessage._id;
    setMessages((prev) =>
      prev.map((msg) =>
        msg._id === messageId
          ? {
              ...msg,
              text: null,
              fileUrl: null,
              fileName: null,
              isDeleted: true,
            }
          : msg
      )
    );
    handleCloseConfirmModal();
    try {
      await deleteMessage(messageId);
      socket.emit("delete_message", { messageId, roomName });
    } catch (error) {
      toast.error("Failed to delete message.");
      setMessages((prev) =>
        prev.map((m) => (m._id === messageId ? selectedMessage : m))
      );
    }
  };

  const handleStartEdit = (message) => {
    setEditingMessage(message);
    setEditText(message.text);
  };
  const handleCancelEdit = () => {
    setEditingMessage(null);
    setEditText("");
  };

  const handleSaveEdit = async () => {
    if (!editingMessage || !editText.trim() || !socket || !chatPartner) return;
    if (editingMessage.messageType !== "text") {
      toast.error("File messages cannot be edited.");
      return handleCancelEdit();
    }
    const roomName = isGroupChat
      ? chatPartner._id
      : [currentUser.id, chatPartner._id].sort().join("-");
    const originalMessage = editingMessage;
    const messageId = editingMessage._id;
    setMessages((prev) =>
      prev.map((msg) =>
        msg._id === messageId ? { ...msg, text: editText, isEdited: true } : msg
      )
    );
    handleCancelEdit();
    try {
      await editMessage(messageId, editText);
      socket.emit("edit_message", { messageId, newText: editText, roomName });
    } catch (error) {
      toast.error("Failed to edit message.");
      setMessages((prev) =>
        prev.map((msg) => (msg._id === messageId ? originalMessage : msg))
      );
    }
  };

  const handleSaveRename = async (newGroupName) => {
    const tempId = `rename_${Date.now()}`;
    try {
      const response = await renameGroup(chatPartner._id, newGroupName, tempId);
      const { groupExists: updatedGroup, newMessage: finalSystemMessage } =
        response.data;

      setChatPartner((prev) => ({
        ...prev,
        name: updatedGroup.groupName,
        groupName: updatedGroup.groupName,
      }));

      setMessages((prev) => [...prev, finalSystemMessage]);

      updateGroups((prevGroups) =>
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

      socket.emit("rename_group", {
        groupId: chatPartner._id,
        updatedGroup,
        newMessage: finalSystemMessage,
      });
    } catch (error) {
      toast.error("Failed to rename group.");
    }
  };

  const handleLeaveGroup = async () => {
    if (!isGroupChat || !chatPartner || !socket) return;
    const tempId = `leave_${Date.now()}`;
    try {
      const response = await leaveGroup(chatPartner._id, tempId);
      const { groupDetail: updatedGroup, newMessage } = response.data;
      socket.emit("leave_group", {
        groupId: chatPartner._id,
        updatedGroup,
        newMessage,
      });
      updateGroups((prev) => prev.filter((g) => g._id !== chatPartner._id));
      toast.success(`You have left the group "${chatPartner.name}"`);
      navigate("/");
    } catch (error) {
      toast.error("Failed to leave group.");
    } finally {
      setIsLeaveModalOpen(false);
    }
  };

  const handleMembersAdded = async (userIds, usernames) => {
    const tempId = `add_${Date.now()}`;
    const names = usernames.join(", ");
    const optimisticMessage = {
      _id: tempId,
      isSystem: true,
      text: `${currentUser.username} added ${names} to the group.`,
    };
    setMessages((prev) => [...prev, optimisticMessage]);
    try {
      const response = await addUserToGroup(chatPartner._id, userIds, tempId);
      const { updatedGroup, newMessage } = response.data;
      setChatPartner((prev) => ({
        ...prev,
        participants: updatedGroup.participants,
      }));
      setMessages((prev) =>
        prev.map((msg) =>
          msg._id === tempId ? { ...newMessage, isSystem: true } : msg
        )
      );
      updateGroups((prev) =>
        prev.map((g) => (g._id === updatedGroup._id ? updatedGroup : g))
      );
      socket.emit("add_members", {
        groupId: chatPartner._id,
        updatedGroup,
        newMessage,
        addedUserIds: userIds,
      });
    } catch (error) {
      toast.error("Failed to add members.");
      setMessages((prev) => prev.filter((msg) => msg._id !== tempId));
    }
  };

  const formatTime = (timestamp) =>
    new Date(timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

  const otherTypingUsers = typingUsers.filter(
    (u) => u !== currentUser.username
  );

  const typingDisplay = () => {
    if (otherTypingUsers.length === 1)
      return `${otherTypingUsers[0]} is typing`;
    if (otherTypingUsers.length > 2)
      return `${otherTypingUsers.length} people are typing`;
    if (otherTypingUsers.length > 1)
      return `${otherTypingUsers.join(" and ")} are typing`;
    return null;
  };

  if (!chatPartner && loadingHistory) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <Spinner />
      </div>
    );
  }
  return (
    <>
      <AddMemberModal
        isOpen={isAddMemberModalOpen}
        onClose={() => setIsAddMemberModalOpen(false)}
        group={chatPartner}
        onMembersAdded={handleMembersAdded}
      />
      {isLeaveModalOpen && (
        <div
          className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setIsLeaveModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-lg bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold">Leave Group</h2>
            <p className="mt-2 text-gray-600">
              Are you sure you want to leave "{chatPartner?.name}"?
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setIsLeaveModalOpen(false)}
                className="cursor-pointer rounded-md bg-gray-200 px-4 py-2 font-semibold text-gray-800 transition hover:bg-gray-300"
              >
                Cancel
              </button>
              <button
                onClick={handleLeaveGroup}
                className="cursor-pointer rounded-md bg-red-600 px-4 py-2 font-semibold text-white transition hover:bg-red-700"
              >
                Yes, Leave
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="flex h-full flex-col font-sans">
        <input
          type="file"
          multiple
          ref={fileInputRef}
          onChange={handleFileSelect}
          style={{ display: "none" }}
        />
        <ChatHeader
          chatPartner={chatPartner}
          isGroupChat={isGroupChat}
          onlineUsers={onlineUsers}
          onAddMemberClick={() => setIsAddMemberModalOpen(true)}
          onSaveRename={handleSaveRename}
          onLeaveGroup={() => setIsLeaveModalOpen(true)}
        />
        <div
          ref={messageContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto bg-gray-100 p-6"
        >
          <div className="flex flex-col gap-4">
            {isFetchingMore && (
              <div className="py-4">
                <Spinner />
              </div>
            )}
            {!hasMoreMessages && !loadingHistory && (
              <p className="text-center text-sm text-gray-500">
                This is the beginning of your conversation.
              </p>
            )}
            {loadingHistory ? (
              <div className="flex h-full items-center justify-center">
                <Spinner />
              </div>
            ) : (
              messages.map((msg) => {
                const idString = String(msg.tempId || msg._id);
                if (
                  msg.isSystem ||
                  idString.startsWith("rename_") ||
                  idString.startsWith("add_") ||
                  idString.startsWith("leave_")
                ) {
                  let icon = <FaPen className="mr-2 shrink-0" />;
                  let color = "text-gray-500";
                  if (
                    idString.startsWith("add_") ||
                    msg.text?.includes("added")
                  ) {
                    icon = <FaUserPlus className="mr-2 shrink-0" />;
                    color = "text-green-600";
                  }
                  if (
                    idString.startsWith("leave_") ||
                    msg.text?.includes("left")
                  ) {
                    icon = <FaUserMinus className="mr-2 shrink-0" />;
                    color = "text-red-600";
                  }
                  return (
                    <div
                      key={idString}
                      className={`flex items-center justify-center gap-1 py-2 text-center text-xs italic ${color}`}
                    >
                      {icon}
                      <span>{msg.text}</span>
                    </div>
                  );
                }
                const isMyMessage = msg.senderId === currentUser.id;
                const isEditing = editingMessage?._id === msg._id;
                return (
                  <div
                    key={idString}
                    className={`group flex items-start gap-2.5 ${
                      isMyMessage ? "justify-end" : "justify-start"
                    }`}
                  >
                    {!isMyMessage && isGroupChat && (
                      <Avatar username={msg.senderUsername} />
                    )}
                    <div
                      className={`flex flex-col ${
                        isMyMessage ? "items-end" : "items-start"
                      }`}
                    >
                      <div
                        className={`max-w-lg rounded-2xl px-4 py-3 shadow-md ${
                          isMyMessage
                            ? "rounded-br-none bg-blue-600 text-white"
                            : "rounded-bl-none bg-gray-700 text-white"
                        }`}
                      >
                        {!isMyMessage && isGroupChat && (
                          <strong className="block text-xs font-bold text-blue-300">
                            {msg.senderUsername}
                          </strong>
                        )}
                        {isEditing ? (
                          <div>
                            <input
                              type="text"
                              value={editText}
                              onChange={(e) => setEditText(e.target.value)}
                              className="w-full rounded border-b border-white/50 bg-transparent text-white outline-none"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === "Enter") handleSaveEdit();
                                if (e.key === "Escape") handleCancelEdit();
                              }}
                            />
                            <div className="mt-2 flex justify-end gap-3 text-xs">
                              <button
                                onClick={handleCancelEdit}
                                className="cursor-pointer hover:underline"
                              >
                                Cancel
                              </button>
                              <button
                                onClick={handleSaveEdit}
                                className="cursor-pointer font-bold hover:underline"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        ) : msg.isDeleted ? (
                          <p className="italic text-gray-400">
                            This message was deleted
                          </p>
                        ) : msg.messageType === "image" ? (
                          <a
                            href={msg.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <img
                              src={msg.fileUrl}
                              alt={msg.fileName}
                              className="mt-2 max-w-xs cursor-pointer rounded-lg"
                            />
                          </a>
                        ) : msg.messageType === "video" ? (
                          <video
                            src={msg.fileUrl}
                            controls
                            className="mt-2 max-w-xs rounded-lg"
                          />
                        ) : msg.messageType === "file" ? (
                          <a
                            href={msg.fileUrl}
                            download={msg.fileName}
                            className="mt-2 flex items-center gap-3 rounded-lg bg-gray-500/50 p-3 hover:bg-gray-500/80"
                          >
                            <FaFileAlt className="shrink-0" />
                            <span className="truncate font-medium">
                              {msg.fileName}
                            </span>
                          </a>
                        ) : (
                          <p className="text-base whitespace-pre-wrap break-words">
                            {msg.text}
                          </p>
                        )}
                      </div>
                      <span className="flex items-center gap-2 px-2 pt-1 text-xs text-gray-400">
                        <span>{formatTime(msg.addedAt || Date.now())}</span>
                        {msg.isEdited && !msg.isDeleted && (
                          <em className="ml-1">(edited)</em>
                        )}
                        {isMyMessage && !msg.isDeleted && chatPartner && (
                          <MessageStatusIcon
                            message={msg}
                            chatPartner={chatPartner}
                            isGroupChat={isGroupChat}
                            onlineUsers={onlineUsers}
                          />
                        )}
                      </span>
                    </div>
                    {isMyMessage && !msg.isDeleted && !isEditing && (
                      <div className="flex flex-col gap-2 text-gray-400 opacity-0 transition group-hover:opacity-100">
                        {msg.messageType === "text" && (
                          <button
                            onClick={() => handleStartEdit(msg)}
                            className="cursor-pointer p-1 hover:text-blue-400"
                          >
                            <FaEdit />
                          </button>
                        )}
                        <button
                          onClick={(e) => handleOpenConfirmModal(e, msg)}
                          className="cursor-pointer p-1 hover:text-red-500"
                        >
                          <FaTrash />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
            {otherTypingUsers.length > 0 && (
              <div className="group flex items-start gap-2.5 justify-start">
                {isGroupChat && otherTypingUsers[0] && (
                  <Avatar username={otherTypingUsers[0]} />
                )}
                <div className="flex flex-col items-start">
                  <div
                    className={`max-w-lg rounded-2xl px-4 py-3 rounded-bl-none bg-gray-700 text-white shadow-md`}
                  >
                    {isGroupChat ? (
                      <div className="flex flex-col items-start">
                        <TypingIndicator />
                        <p className="pt-1 text-xs font-bold text-blue-300">
                          {typingDisplay()}
                        </p>
                      </div>
                    ) : (
                      <TypingIndicator />
                    )}
                  </div>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>
        </div>
        <footer className="relative shrink-0 border-t bg-white p-4 shadow-[0_-2px_5px_-1px_rgba(0,0,0,0.05)]">
          <UploadProgress uploads={uploads} />
          <div className="flex items-end gap-2">
            <AttachmentMenu onOptionSelect={handleAttachmentOptionSelect} />
            <TextareaAutosize
              value={newMessage}
              onChange={handleNewMessageChange}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Type a message..."
              className="w-full resize-none rounded-xl border bg-gray-100 px-4 py-2.5 text-base focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              rows={1}
              maxRows={5}
            />
            <button
              onClick={handleSend}
              className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-blue-600 text-white transition hover:bg-blue-700 disabled:bg-blue-400"
              disabled={!newMessage.trim()}
            >
              <FaPaperPlane size={18} />
            </button>
          </div>
        </footer>
        {isConfirmModalOpen && (
          <div
            className="absolute inset-0 z-10 flex items-center justify-center bg-black/60 backdrop-blur-sm"
            onClick={handleCloseConfirmModal}
          >
            <div
              className="w-full max-w-sm rounded-lg bg-white p-6 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="text-lg font-bold">Delete Message</h2>
              <p className="mt-2 text-gray-600">
                Are you sure you want to permanently delete this message?
              </p>
              <div className="mt-6 flex justify-end gap-3">
                <button
                  onClick={handleCloseConfirmModal}
                  className="cursor-pointer rounded-md bg-gray-200 px-4 py-2 font-semibold text-gray-800 transition hover:bg-gray-300"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmDelete}
                  className="cursor-pointer rounded-md bg-red-600 px-4 py-2 font-semibold text-white transition hover:bg-red-700"
                >
                  Yes, Delete
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
};
export default ChatPage;
