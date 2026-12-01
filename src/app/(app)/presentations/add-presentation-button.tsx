"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

type DoctorOption = { _id: string; name: string; doctorCode?: string; city?: string };

export function AddPresentationButton() {
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({
    title: "",
    assigningType: "Doctor",
    assignedTo: "",
    assignedToId: "",
    description: "",
  });
  const [saving, setSaving] = useState(false);
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [loadingDoctors, setLoadingDoctors] = useState(false);

  // Every doctor in the system, loaded when the dialog opens
  const openModal = async () => {
    setShowModal(true);
    setLoadingDoctors(true);
    try {
      const res = await fetch("/api/sfa/doctors?limit=10000");
      const data = await res.json();
      const items = (data.items || []) as (DoctorOption & { isActive?: boolean })[];
      setDoctors(
        items
          .filter((d) => d.isActive !== false)
          .sort((a, b) => a.name.localeCompare(b.name))
      );
    } catch (error) {
      console.error("Error loading doctors:", error);
    } finally {
      setLoadingDoctors(false);
    }
  };

  const doctorLabel = (d: DoctorOption) =>
    [d.name, d.doctorCode && `(${d.doctorCode})`, d.city && `- ${d.city}`].filter(Boolean).join(" ");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.title || !formData.assignedTo) {
      alert("Please fill all required fields");
      return;
    }

    setSaving(true);

    try {
      const response = await fetch("/api/presentations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      if (response.ok) {
        alert("Presentation added successfully");
        setShowModal(false);
        window.location.reload();
      } else {
        const error = await response.json();
        alert(error.error || "Failed to add presentation");
      }
    } catch (error) {
      console.error("Error adding presentation:", error);
      alert("Error adding presentation");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        onClick={openModal}
        className="flex items-center gap-2 rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
      >
        Add New <Plus className="h-4 w-4" />
      </button>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b pb-3">
              <h2 className="text-xl font-semibold">Add Presentation</h2>
              <button
                onClick={() => setShowModal(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Presentation Name */}
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Presentation Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  required
                />
              </div>

              {/* Assigned To */}
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Assigned To <span className="text-red-500">*</span>
                </label>
                <select
                  value={formData.assignedToId}
                  onChange={(e) => {
                    const doctor = doctors.find((d) => d._id === e.target.value);
                    setFormData({
                      ...formData,
                      assigningType: "Doctor",
                      assignedToId: doctor?._id ?? "",
                      assignedTo: doctor?.name ?? "",
                    });
                  }}
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  required
                >
                  <option value="">
                    {loadingDoctors
                      ? "Loading doctors..."
                      : doctors.length
                        ? "Select doctor"
                        : "No doctors added yet"}
                  </option>
                  {doctors.map((d) => (
                    <option key={d._id} value={d._id}>
                      {doctorLabel(d)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Description */}
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Description
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) =>
                    setFormData({ ...formData, description: e.target.value })
                  }
                  rows={3}
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </div>

              {/* Buttons */}
              <div className="flex justify-end gap-2 border-t pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
                >
                  {saving ? "Adding..." : "Add"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
