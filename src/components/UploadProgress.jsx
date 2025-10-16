import React from "react";
import { FaFileAlt, FaSpinner, FaTimesCircle } from "react-icons/fa";

const UploadProgress = ({ uploads }) => {
  const uploadEntries = Object.entries(uploads);

  if (uploadEntries.length === 0) {
    return null;
  }

  return (
    <div className="absolute bottom-20 left-1/2 w-full max-w-md -translate-x-1/2 rounded-lg bg-white p-4 shadow-2xl">
      <h3 className="mb-2 font-bold text-gray-800">Uploading Files...</h3>
      <ul className="space-y-3">
        {uploadEntries.map(([tempId, upload]) => (
          <li key={tempId} className="flex items-center gap-3">
            <FaFileAlt className="shrink-0 text-gray-400" />
            <div className="flex-grow overflow-hidden">
              <p className="truncate text-sm font-medium text-gray-700">
                {upload.name}
              </p>
              <div className="mt-1 h-2 w-full rounded-full bg-gray-200">
                <div
                  className="h-2 rounded-full bg-blue-500 transition-all duration-300"
                  style={{ width: `${upload.percentage || 0}%` }}
                ></div>
              </div>
            </div>
            <div className="shrink-0 text-sm font-semibold">
              {upload.status === "failed" ? (
                <FaTimesCircle className="text-red-500" />
              ) : (
                <span className="text-gray-500">{`${
                  upload.percentage || 0
                }%`}</span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default UploadProgress;
