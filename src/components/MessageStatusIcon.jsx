import React from "react";
import { BsCheck, BsCheck2All } from "react-icons/bs";

const MessageStatusIcon = ({
  message,
  chatPartner,
  isGroupChat,
  onlineUsers,
}) => {
  if (!message || !chatPartner || (isGroupChat && !chatPartner.participants)) {
    return <BsCheck size={18} className="text-gray-400" />;
  }

  const otherParticipants = isGroupChat
    ? chatPartner.participants.filter((p) => p !== message.senderId)
    : [chatPartner._id];

  // --- BUG FIX IS HERE ---
  // If there are no other participants in the chat, just show "Sent".
  if (otherParticipants.length === 0) {
    return <BsCheck size={18} className="text-gray-400" />;
  }

  // Read by all (Blue Double Tick)
  if (
    message.readBy &&
    otherParticipants.every((p) => message.readBy.includes(p))
  ) {
    return <BsCheck2All size={18} className="text-blue-500" />;
  }

  // Delivered logic
  if (isGroupChat) {
    if (
      message.deliveredTo &&
      otherParticipants.every((p) => message.deliveredTo.includes(p))
    ) {
      return <BsCheck2All size={18} className="text-gray-400" />;
    }
  } else {
    if (onlineUsers.includes(chatPartner._id)) {
      return <BsCheck2All size={18} className="text-gray-400" />;
    }
  }

  // Sent (Single Tick)
  return <BsCheck size={18} className="text-gray-400" />;
};

export default MessageStatusIcon;
