import React, { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { FaPlus, FaComments, FaUserFriends } from "react-icons/fa";
import Avatar from "./Avatar";
import Spinner from "./Spinner";
import CreateGroupModal from "./CreateGroupModal";
import MessageStatusIcon from "./MessageStatusIcon";

const UserList = () => {
  // --- STATE AND DATA FETCHING IS NOW HANDLED BY AuthContext ---
  const {
    user,
    onlineUsers,
    users, // Get users from context
    groups, // Get groups from context
    isChatListLoading, // Get loading state from context
    updateGroups,
    clearUnreadCount, // Get the new function from context
  } = useAuth();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("directs");
  const { pathname } = useLocation();

  React.useEffect(() => {
    if (pathname.startsWith("/group")) {
      setActiveTab("groups");
    } else {
      setActiveTab("directs");
    }
  }, [pathname]);

  const handleGroupCreated = () => {
    // This is simpler now, just refetches from the context's source
    // In a real app, you'd ideally just add the new group to the context state
  };

  const handleChatSelect = (id, isGroup) => {
    // When a user clicks a chat, call the new function to clear its unread count
    clearUnreadCount(id, isGroup);
  };

  const TabButton = ({ tabName, label, icon }) => (
    <button
      onClick={() => setActiveTab(tabName)}
      className={`flex flex-1 items-center justify-center gap-2 p-3 text-sm font-semibold transition-colors ${
        activeTab === tabName
          ? "border-b-2 border-blue-500 text-white"
          : "border-b-2 border-transparent text-gray-400 hover:text-gray-200"
      }`}
    >
      {icon}
      {label}
    </button>
  );

  const renderLastMessage = (msg, chatPartner) => {
    if (!msg)
      return <p className="truncate text-sm text-gray-400">No messages yet</p>;
    const isMe = msg.senderId === user.id;
    return (
      <div className="flex items-center gap-1 text-sm text-gray-400">
        {isMe && (
          <MessageStatusIcon
            message={msg}
            chatPartner={chatPartner}
            isGroupChat={!!(msg.onModel && msg.onModel === "Group")}
            onlineUsers={onlineUsers}
          />
        )}
        <p className="truncate">
          {msg.isDeleted ? "Message deleted" : msg.text}
        </p>
      </div>
    );
  };

  return (
    <>
      <CreateGroupModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onGroupCreated={handleGroupCreated}
      />
      <div className="flex h-full flex-col">
        <div className="shrink-0 border-b border-gray-700 p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-white">Chats</h2>
            <button
              onClick={() => setIsModalOpen(true)}
              className="flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
              title="Create a new group"
            >
              <FaPlus /> New Group
            </button>
          </div>
          <div className="mt-4 flex border-b border-gray-700">
            <TabButton
              tabName="directs"
              label="Direct Messages"
              icon={<FaComments />}
            />
            <TabButton
              tabName="groups"
              label="Groups"
              icon={<FaUserFriends />}
            />
          </div>
        </div>
        <div className="flex-grow overflow-y-auto">
          {isChatListLoading ? (
            <div className="mt-10">
              <Spinner />
            </div>
          ) : (
            <>
              {activeTab === "directs" && (
                <ul>
                  {users.map((chatUser) => (
                    <li key={chatUser._id}>
                      <NavLink
                        to={`/chat/${chatUser._id}`}
                        onClick={() => handleChatSelect(chatUser._id, false)}
                        className={({ isActive }) =>
                          `flex items-center gap-4 px-6 py-4 transition-colors ${
                            isActive ? "bg-gray-900/50" : "hover:bg-gray-700/50"
                          }`
                        }
                      >
                        <div className="relative shrink-0">
                          <Avatar username={chatUser.username} />
                          {onlineUsers.includes(chatUser._id) ? (
                            <div
                              className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-gray-800 bg-green-500"
                              title="Online"
                            ></div>
                          ) : (
                            <div
                              className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-gray-800 bg-gray-500"
                              title="Offline"
                            ></div>
                          )}
                        </div>
                        <div className="flex-grow overflow-hidden">
                          <p className="font-medium text-gray-200">
                            {chatUser.username}
                          </p>
                          {renderLastMessage(chatUser.lastMessage, chatUser)}
                        </div>
                        {chatUser.unreadCount > 0 && (
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-green-500 text-xs font-bold text-white">
                            {chatUser.unreadCount}
                          </span>
                        )}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              )}
              {activeTab === "groups" && (
                <ul>
                  {groups.length > 0 ? (
                    groups.map((group) => (
                      <li key={group._id}>
                        <NavLink
                          to={`/group/${group._id}`}
                          onClick={() => handleChatSelect(group._id, true)}
                          className={({ isActive }) =>
                            `flex items-center gap-4 px-6 py-4 transition-colors ${
                              isActive
                                ? "bg-gray-900/50"
                                : "hover:bg-gray-700/50"
                            }`
                          }
                        >
                          <Avatar username={group.groupName} />
                          <div className="flex-grow overflow-hidden">
                            <p className="font-medium text-gray-200">
                              {group.groupName}
                            </p>
                            {renderLastMessage(group.lastMessage, group)}
                          </div>
                          {group.unreadCount > 0 && (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-green-500 text-xs font-bold text-white">
                              {group.unreadCount}
                            </span>
                          )}
                        </NavLink>
                      </li>
                    ))
                  ) : (
                    <p className="px-6 py-4 text-center text-sm text-gray-400">
                      No groups yet. Create one!
                    </p>
                  )}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
};
export default UserList;
