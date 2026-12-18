import React, { useState } from 'react';
import {
  Plus,
  Search,
  Wrench,
  Edit3,
  Users,
  Building2,
  X,
  CheckCircle2,
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { Classroom, RoomType } from '../../types';
import { RoomStatusBadge } from '../../components/StatusBadge';
import { FACILITY_CATALOG } from '../../data/mockData';
import { getTodayDateStr } from '../../utils/date';

export const ClassroomsPage: React.FC = () => {
  const {
    buildings,
    floors,
    classrooms,
    bookings,
    getLiveRoomStatus,
    addClassroom,
    updateClassroom,
    toggleClassroomMaintenance,
  } = useData();

  const [search, setSearch] = useState('');
  const [buildingFilter, setBuildingFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Classroom | null>(null);

  // Form state
  const [roomCode, setRoomCode] = useState('');
  const [roomNumber, setRoomNumber] = useState('');
  const [name, setName] = useState('');
  const [buildingId, setBuildingId] = useState(buildings[0]?.id || '');
  const [floorId, setFloorId] = useState(floors[0]?.id || '');
  const [seatingCapacity, setSeatingCapacity] = useState(40);
  const [roomType, setRoomType] = useState<RoomType>('LECTURE_HALL');
  const [selectedFacilities, setSelectedFacilities] = useState<string[]>(['fac-proj', 'fac-ac', 'fac-wifi']);

  const openAdd = () => {
    setEditing(null);
    setRoomCode('');
    setRoomNumber('');
    setName('');
    setBuildingId(buildings[0]?.id || '');
    setFloorId(floors.find((f) => f.buildingId === buildings[0]?.id)?.id || '');
    setSeatingCapacity(40);
    setRoomType('LECTURE_HALL');
    setSelectedFacilities(['fac-proj', 'fac-ac', 'fac-wifi']);
    setModalOpen(true);
  };

  const openEdit = (c: Classroom) => {
    setEditing(c);
    setRoomCode(c.roomCode);
    setRoomNumber(c.roomNumber);
    setName(c.name);
    setBuildingId(c.buildingId);
    setFloorId(c.floorId);
    setSeatingCapacity(c.seatingCapacity);
    setRoomType(c.roomType);
    setSelectedFacilities(c.facilities.map((f) => f.id));
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const facs = FACILITY_CATALOG.filter((f) => selectedFacilities.includes(f.id)).map((f) => ({
      ...f,
      quantity: 1,
      isOperational: true,
    }));

    if (editing) {
      updateClassroom(editing.id, {
        roomCode,
        roomNumber,
        name,
        buildingId,
        floorId,
        seatingCapacity,
        roomType,
        facilities: facs,
      });
    } else {
      addClassroom({
        roomCode,
        roomNumber,
        name,
        buildingId,
        floorId,
        seatingCapacity,
        roomType,
        status: 'ACTIVE',
        facilities: facs,
        mapPosition: { row: 1, col: 1 },
      });
    }
    setModalOpen(false);
  };

  const filtered = classrooms.filter((c) => {
    const matchBuilding = buildingFilter === 'ALL' || c.buildingId === buildingFilter;
    const q = search.toLowerCase();
    const matchSearch =
      !q || c.roomCode.toLowerCase().includes(q) || c.name.toLowerCase().includes(q);
    return matchBuilding && matchSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-headline-lg font-semibold">Classroom Management</h1>
          <p className="text-body-sm text-secondary-text mt-0.5">
            Register rooms, configure capacities &amp; facilities, and toggle maintenance blocks.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="px-4 py-2 rounded-DEFAULT bg-primary-navy hover:bg-deep-navy text-white text-body-sm font-medium inline-flex items-center gap-2"
        >
          <Plus className="w-4 h-4" />
          Add Classroom
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by room code or name..."
            className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-body-sm"
          />
        </div>
        <select
          value={buildingFilter}
          onChange={(e) => setBuildingFilter(e.target.value)}
          className="px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-body-sm"
        >
          <option value="ALL">All Buildings</option>
          {buildings.map((b) => (
            <option key={b.id} value={b.id}>
              {b.code} — {b.name}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-light-outline dark:border-dark-outline text-label-sm text-secondary-text">
              <th className="py-3 px-4">Room</th>
              <th className="py-3 px-4">Building / Floor</th>
              <th className="py-3 px-4">Type</th>
              <th className="py-3 px-4">Capacity</th>
              <th className="py-3 px-4">Live Status</th>
              <th className="py-3 px-4">Professor</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline dark:divide-dark-outline text-body-sm">
            {filtered.map((c) => {
              const b = buildings.find((x) => x.id === c.buildingId);
              const f = floors.find((x) => x.id === c.floorId);
              const today = getTodayDateStr();
              const live = getLiveRoomStatus(c, today);
              const activeBooking =
                c.status !== 'UNDER_MAINTENANCE'
                  ? bookings.find(
                      (bk) =>
                        bk.classroomId === c.id &&
                        bk.bookingDate === today &&
                        bk.status === 'CONFIRMED' &&
                        bk.startTime < '11:30' &&
                        bk.endTime > '10:30'
                    )
                  : undefined;
              return (
                <tr key={c.id} className="hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low">
                  <td className="py-3 px-4">
                    <div className="font-mono text-mono-sm font-semibold text-accent-teal">{c.roomCode}</div>
                    <div className="font-medium text-light-on-surface dark:text-dark-on-surface">{c.name}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div>{b?.name}</div>
                    <div className="text-[12px] text-secondary-text">{f?.floorName}</div>
                  </td>
                  <td className="py-3 px-4 text-[12px]">{c.roomType.replace('_', ' ')}</td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-secondary-text" />
                      {c.seatingCapacity}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <RoomStatusBadge status={live} size="sm" />
                  </td>
                  <td className="py-3 px-4">
                    {activeBooking ? (
                      <div>
                        <div className="font-medium text-light-on-surface dark:text-dark-on-surface">
                          {activeBooking.userName}
                        </div>
                        <div className="text-[12px] text-secondary-text">
                          {activeBooking.title}
                        </div>
                      </div>
                    ) : (
                      <span className="text-secondary-text">-</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        aria-label={`Edit classroom ${c.roomCode}`}
                        className="p-1.5 rounded-DEFAULT border border-light-outline dark:border-dark-outline hover:border-accent-teal"
                        title="Edit classroom"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleClassroomMaintenance(c.id)}
                        className={`px-2.5 py-1 rounded-DEFAULT text-[12px] font-medium border ${
                          c.status === 'UNDER_MAINTENANCE'
                            ? 'border-available/40 bg-available-tint text-on-available-tint'
                            : 'border-maintenance/40 bg-maintenance-tint text-on-maintenance-tint'
                        }`}
                      >
                        {c.status === 'UNDER_MAINTENANCE' ? 'Restore Active' : 'Set Maintenance'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-deep-navy/50 p-4">
          <div className="w-full max-w-lg bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-6">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-light-outline dark:border-dark-outline">
              <h2 className="text-headline-md font-semibold">
                {editing ? `Edit ${editing.roomCode}` : 'Add New Classroom'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-label-sm font-medium mb-1">Room Code</label>
                  <input
                    required
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value)}
                    placeholder="CSB-301"
                    className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
                  />
                </div>
                <div>
                  <label className="block text-label-sm font-medium mb-1">Room Number</label>
                  <input
                    required
                    value={roomNumber}
                    onChange={(e) => setRoomNumber(e.target.value)}
                    placeholder="301"
                    className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-label-sm font-medium mb-1">Room Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Quantum Computing Seminar Room"
                  className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-label-sm font-medium mb-1">Building</label>
                  <select
                    value={buildingId}
                    onChange={(e) => {
                      setBuildingId(e.target.value);
                      const fl = floors.find((x) => x.buildingId === e.target.value);
                      if (fl) setFloorId(fl.id);
                    }}
                    className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
                  >
                    {buildings.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-label-sm font-medium mb-1">Floor</label>
                  <select
                    value={floorId}
                    onChange={(e) => setFloorId(e.target.value)}
                    className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
                  >
                    {floors.filter((f) => f.buildingId === buildingId).map((f) => (
                      <option key={f.id} value={f.id}>{f.floorName}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-label-sm font-medium mb-1">Capacity</label>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={seatingCapacity}
                    onChange={(e) => setSeatingCapacity(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
                  />
                </div>
                <div>
                  <label className="block text-label-sm font-medium mb-1">Room Type</label>
                  <select
                    value={roomType}
                    onChange={(e) => setRoomType(e.target.value as RoomType)}
                    className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
                  >
                    <option value="LECTURE_HALL">Lecture Hall</option>
                    <option value="LAB">Lab</option>
                    <option value="SEMINAR_ROOM">Seminar Room</option>
                    <option value="AUDITORIUM">Auditorium</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-label-sm font-medium mb-1.5">Facilities</label>
                <div className="flex flex-wrap gap-2">
                  {FACILITY_CATALOG.map((fac) => {
                    const checked = selectedFacilities.includes(fac.id);
                    return (
                      <button
                        key={fac.id}
                        type="button"
                        onClick={() =>
                          setSelectedFacilities((prev) =>
                            checked ? prev.filter((id) => id !== fac.id) : [...prev, fac.id]
                          )
                        }
                        className={`px-2.5 py-1 rounded-full text-label-sm border ${
                          checked
                            ? 'bg-light-teal text-on-light-teal border-accent-teal/40'
                            : 'border-light-outline dark:border-dark-outline text-secondary-text'
                        }`}
                      >
                        {fac.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-DEFAULT border border-light-outline dark:border-dark-outline text-body-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-DEFAULT bg-primary-navy text-white text-body-sm font-medium"
                >
                  {editing ? 'Save Changes' : 'Create Classroom'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const BuildingsPage: React.FC = () => {
  const { buildings, floors, classrooms, addBuilding, addFloor } = useData();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [desc, setDesc] = useState('');
  const [floorBuildingId, setFloorBuildingId] = useState(buildings[0]?.id || '');
  const [floorNum, setFloorNum] = useState(3);
  const [floorName, setFloorName] = useState('3rd Floor');
  const [toast, setToast] = useState('');

  const handleAddBuilding = (e: React.FormEvent) => {
    e.preventDefault();
    addBuilding({ name, code: code.toUpperCase(), description: desc });
    setName('');
    setCode('');
    setDesc('');
    setToast('Building registered.');
  };

  const handleAddFloor = (e: React.FormEvent) => {
    e.preventDefault();
    addFloor({ buildingId: floorBuildingId, floorNumber: floorNum, floorName });
    setToast('Floor added.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-headline-lg font-semibold">Building &amp; Floor Management</h1>
        <p className="text-body-sm text-secondary-text mt-0.5">
          Configure campus blocks, academic buildings, and floor hierarchies.
        </p>
      </div>

      {toast && (
        <div className="p-3 rounded-DEFAULT bg-available-tint text-on-available-tint border border-available/30 text-body-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-available" />
          {toast}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
          {buildings.map((b) => {
            const bFloors = floors.filter((f) => f.buildingId === b.id);
            const bRooms = classrooms.filter((c) => c.buildingId === b.id);
            return (
              <div
                key={b.id}
                className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5 space-y-3"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <span className="font-mono text-mono-sm text-accent-teal font-semibold">{b.code}</span>
                    <h3 className="text-title-md font-semibold">{b.name}</h3>
                  </div>
                  <Building2 className="w-5 h-5 text-primary-navy dark:text-dark-primary" />
                </div>
                <p className="text-body-sm text-secondary-text">{b.description}</p>
                <div className="flex items-center gap-4 text-label-sm pt-2 border-t border-light-outline dark:border-dark-outline">
                  <span>{bFloors.length} Floors</span>
                  <span>{bRooms.length} Classrooms</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="space-y-4">
          <form
            onSubmit={handleAddBuilding}
            className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5 space-y-3"
          >
            <h3 className="text-title-md font-semibold">Add Building</h3>
            <input
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Code (e.g., BIO)"
              className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            />
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Building Name"
              className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            />
            <input
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="Description"
              className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            />
            <button
              type="submit"
              className="w-full py-2 rounded-DEFAULT bg-primary-navy text-white text-body-sm font-medium"
            >
              Register Building
            </button>
          </form>

          <form
            onSubmit={handleAddFloor}
            className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5 space-y-3"
          >
            <h3 className="text-title-md font-semibold">Add Floor</h3>
            <select
              value={floorBuildingId}
              onChange={(e) => setFloorBuildingId(e.target.value)}
              className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            >
              {buildings.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                value={floorNum}
                onChange={(e) => setFloorNum(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
              />
              <input
                required
                value={floorName}
                onChange={(e) => setFloorName(e.target.value)}
                placeholder="Floor Name"
                className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded-DEFAULT border border-accent-teal text-accent-teal hover:bg-light-teal text-body-sm font-medium"
            >
              Add Floor
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
