import React, { useState, useRef, useEffect } from "react";
import { FaPlus, FaImage, FaVideo, FaFileAlt } from "react-icons/fa";

const AttachmentMenu = ({ onOptionSelect }) => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const handleSelect = (type) => {
    onOptionSelect(type);
    setIsOpen(false);
  };

  return (
    <div ref={menuRef} className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-gray-200 text-gray-600 transition hover:bg-gray-300"
        title="Attach a file"
      >
        <FaPlus size={18} />
      </button>

      {isOpen && (
        <div className="absolute bottom-full mb-2 w-48 rounded-lg bg-white p-2 shadow-lg ring-1 ring-black ring-opacity-5">
          <button
            onClick={() => handleSelect("image")}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
          >
            <FaImage className="text-blue-500" />
            <span>Image</span>
          </button>
          <button
            onClick={() => handleSelect("video")}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
          >
            <FaVideo className="text-red-500" />
            <span>Video</span>
          </button>
          <button
            onClick={() => handleSelect("document")}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
          >
            <FaFileAlt className="text-green-500" />
            <span>Document</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default AttachmentMenu;
