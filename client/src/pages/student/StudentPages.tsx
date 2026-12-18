import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  PlusCircle,
  ClipboardList,
  Map,
  Sparkles,
  Upload,
  CheckCircle2,
  Search,
  Clock,
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { KpiCard } from '../../components/KpiCard';
import { IssueStatusBadge, PriorityBadge } from '../../components/StatusBadge';
import { IssueCategory, IssueLocationType } from '../../types';
import { TODAY } from '../../data/mockData';

export const StudentDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const { issues, classrooms, getLiveRoomStatus } = useData();

  const myIssues = issues.filter((i) => i.reportedById === user?.id);
  const availableRooms = classrooms.filter((c) => getLiveRoomStatus(c, TODAY) === 'AVAILABLE').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-headline-lg font-semibold">Student Campus Portal</h1>
          <p className="text-body-sm text-secondary-text mt-0.5">
            Explore live classroom availability and report campus maintenance issues.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/floor-map"
            className="px-4 py-2 rounded-DEFAULT border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface text-body-sm font-medium inline-flex items-center gap-2"
          >
            <Map className="w-4 h-4 text-accent-teal" />
            Campus Floor Map
          </Link>
          <Link
            to="/student/report"
            className="px-4 py-2 rounded-DEFAULT bg-primary-navy text-white text-body-sm font-medium inline-flex items-center gap-2"
          >
            <PlusCircle className="w-4 h-4" />
            Report Issue
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          title="My Reported Issues"
          value={myIssues.length}
          subtitle="Tracked with Complaint ID"
          icon={<ClipboardList className="w-5 h-5" />}
          accent="teal"
        />
        <KpiCard
          title="Open Campus Rooms"
          value={availableRooms}
          subtitle="Available for study / events"
          icon={<Map className="w-5 h-5" />}
          accent="available"
        />
        <KpiCard
          title="Resolved Issues"
          value={myIssues.filter((i) => i.status === 'RESOLVED' || i.status === 'CLOSED').length}
          subtitle="Completed by maintenance"
          icon={<CheckCircle2 className="w-5 h-5" />}
          accent="navy"
        />
      </div>

      <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-title-md font-semibold">Recent Reports</h2>
          <Link to="/student/issues" className="text-label-sm text-accent-teal hover:underline">
            Track All Issues
          </Link>
        </div>
        {myIssues.length === 0 ? (
          <p className="text-body-sm text-secondary-text py-6 text-center">
            You haven&apos;t reported any issues yet.
          </p>
        ) : (
          <div className="space-y-3">
            {myIssues.map((iss) => (
              <div
                key={iss.id}
                className="p-3 rounded-DEFAULT border border-light-outline dark:border-dark-outline flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-mono-sm font-semibold text-accent-teal">
                      {iss.complaintId}
                    </span>
                    <PriorityBadge priority={iss.priority} />
                  </div>
                  <div className="font-medium mt-1">{iss.locationDescription}</div>
                  <div className="text-body-sm text-secondary-text">{iss.description}</div>
                </div>
                <IssueStatusBadge status={iss.status} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const ReportIssuePage: React.FC = () => {
  const [params] = useSearchParams();
  const { buildings, floors, classrooms, createIssue } = useData();
  const { user } = useAuth();
  const navigate = useNavigate();

  const preselectedRoom = params.get('room') || '';
  const [locationType, setLocationType] = useState<IssueLocationType>(
    preselectedRoom ? 'CLASSROOM' : 'CLASSROOM'
  );
  const [classroomId, setClassroomId] = useState(preselectedRoom || classrooms[0]?.id || '');
  const [buildingId, setBuildingId] = useState(buildings[0]?.id || '');
  const [locationDescription, setLocationDescription] = useState('');
  const [category, setCategory] = useState<IssueCategory>('PROJECTOR_SMART_BOARD');
  const [description, setDescription] = useState('');
  const [isSafetyHazard, setIsSafetyHazard] = useState(false);
  const [makesRoomUnusable, setMakesRoomUnusable] = useState(false);
  const [images, setImages] = useState<string[]>([]);
  const [createdComplaintId, setCreatedComplaintId] = useState<string | null>(null);

  const runAiDetect = (text: string) => {
    const lower = text.toLowerCase();
    if (lower.includes('projector') || lower.includes('screen') || lower.includes('smart')) {
      setCategory('PROJECTOR_SMART_BOARD');
    } else if (lower.includes('spark') || lower.includes('power') || lower.includes('light') || lower.includes('switch')) {
      setCategory('ELECTRICAL');
    } else if (lower.includes('water') || lower.includes('leak') || lower.includes('pipe')) {
      setCategory('PLUMBING');
    } else if (lower.includes('ac') || lower.includes('cooling') || lower.includes('air')) {
      setCategory('AIR_CONDITIONING');
    } else if (lower.includes('chair') || lower.includes('desk') || lower.includes('bench')) {
      setCategory('FURNITURE_DEFECT');
    } else if (lower.includes('wifi') || lower.includes('network') || lower.includes('internet')) {
      setCategory('INTERNET_NETWORK');
    }
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 5 - images.length);
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setImages((prev) => [...prev, reader.result as string].slice(0, 5));
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const room = classrooms.find((c) => c.id === classroomId);
    const derivedBuildingId = locationType === 'CLASSROOM' && room ? room.buildingId : buildingId;
    const derivedFloorId = locationType === 'CLASSROOM' && room ? room.floorId : floors.find((f) => f.buildingId === buildingId)?.id;
    const finalLocationDesc =
      locationType === 'CLASSROOM' && room
        ? `${room.roomCode} — ${room.name}${locationDescription ? ` (${locationDescription})` : ''}`
        : locationDescription || 'General Campus Area';

    const issue = createIssue({
      reportedById: user.id,
      reportedByName: user.fullName,
      reporterRole: user.role,
      reporterDepartmentCode: user.departmentCode || 'IT',
      buildingId: derivedBuildingId,
      floorId: derivedFloorId,
      classroomId: locationType === 'CLASSROOM' ? classroomId : undefined,
      locationType,
      locationDescription: finalLocationDesc,
      category,
      isSafetyHazard,
      makesRoomUnusable,
      description,
      images,
    });
    setCreatedComplaintId(`${issue.complaintId}|${issue.routedToHodName || ''}|${issue.reporterDepartmentCode || ''}`);
  };

  if (createdComplaintId) {
    return (
      <div className="max-w-lg mx-auto bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-available-tint text-available mx-auto flex items-center justify-center">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <h2 className="text-headline-md font-semibold">Issue Reported Successfully</h2>
        <p className="text-body-sm text-secondary-text">
          Your Complaint ID is{' '}
          <span className="font-mono font-semibold text-primary-navy dark:text-dark-primary">
            {createdComplaintId.split('|')[0]}
          </span>
          . Routed to{' '}
          <strong>{createdComplaintId.split('|')[1] || 'Department HOD'}</strong> (
          {createdComplaintId.split('|')[2] || 'Dept'} HOD) and visible to the Dean.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate('/student/issues')}
            className="px-4 py-2 rounded-DEFAULT bg-primary-navy text-white text-body-sm font-medium"
          >
            Track Complaint
          </button>
          <button
            type="button"
            onClick={() => {
              setCreatedComplaintId(null);
              setDescription('');
              setImages([]);
            }}
            className="px-4 py-2 rounded-DEFAULT border border-light-outline dark:border-dark-outline text-body-sm"
          >
            Report Another
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-headline-lg font-semibold">Report Maintenance Issue</h1>
        <p className="text-body-sm text-secondary-text mt-0.5">
          Report classroom equipment faults or general campus hazards with AI-assisted categorization.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-6 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-label-lg font-medium mb-1">Location Type</label>
            <select
              value={locationType}
              onChange={(e) => setLocationType(e.target.value as IssueLocationType)}
              className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            >
              <option value="CLASSROOM">Classroom / Lab</option>
              <option value="CORRIDOR">Corridor</option>
              <option value="WASHROOM">Washroom</option>
              <option value="STAIRS_LIFT">Stairs / Lift</option>
              <option value="OUTDOOR">Outdoor Campus</option>
              <option value="OTHER">Other</option>
            </select>
          </div>

          {locationType === 'CLASSROOM' ? (
            <div>
              <label className="block text-label-lg font-medium mb-1">Classroom</label>
              <select
                value={classroomId}
                onChange={(e) => setClassroomId(e.target.value)}
                className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
              >
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.roomCode} — {c.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-label-lg font-medium mb-1">Building</label>
              <select
                value={buildingId}
                onChange={(e) => setBuildingId(e.target.value)}
                className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
              >
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div>
          <label className="block text-label-lg font-medium mb-1">
            Specific Location Spot {locationType !== 'CLASSROOM' && '*'}
          </label>
          <input
            required={locationType !== 'CLASSROOM'}
            value={locationDescription}
            onChange={(e) => setLocationDescription(e.target.value)}
            placeholder="e.g., Near podium HDMI port or 1st Floor water cooler"
            className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
          />
        </div>

        <div>
          <label className="block text-label-lg font-medium mb-1">Problem Description</label>
          <textarea
            rows={3}
            required
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              runAiDetect(e.target.value);
            }}
            placeholder="Describe what is broken or unsafe (AI auto-detects category as you type)..."
            className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-label-lg font-medium">Category</label>
            <span className="inline-flex items-center gap-1 text-[11px] text-accent-teal font-medium">
              <Sparkles className="w-3 h-3" /> AI Auto-Classified
            </span>
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as IssueCategory)}
            className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
          >
            <option value="PROJECTOR_SMART_BOARD">Projector / Smart Board</option>
            <option value="ELECTRICAL">Electrical</option>
            <option value="AIR_CONDITIONING">Air Conditioning</option>
            <option value="PLUMBING">Plumbing</option>
            <option value="FURNITURE_DEFECT">Furniture Defect</option>
            <option value="FURNITURE_SHORTAGE">Furniture Shortage</option>
            <option value="INTERNET_NETWORK">Internet / WiFi</option>
            <option value="CLEANING">Cleaning</option>
            <option value="OTHER">Other</option>
          </select>
        </div>

        <div className="flex flex-col sm:flex-row gap-4 pt-1">
          <label className="inline-flex items-center gap-2 text-body-sm cursor-pointer">
            <input
              type="checkbox"
              checked={isSafetyHazard}
              onChange={(e) => setIsSafetyHazard(e.target.checked)}
              className="rounded text-occupied focus:ring-occupied"
            />
            <span>Safety Hazard (Critical SLA)</span>
          </label>
          <label className="inline-flex items-center gap-2 text-body-sm cursor-pointer">
            <input
              type="checkbox"
              checked={makesRoomUnusable}
              onChange={(e) => setMakesRoomUnusable(e.target.checked)}
              className="rounded text-accent-teal focus:ring-accent-teal"
            />
            <span>Makes Room Unusable</span>
          </label>
        </div>

        <div>
          <label className="block text-label-lg font-medium mb-1">Attach Photos (up to 5)</label>
          <label className="flex items-center justify-center gap-2 p-4 rounded-DEFAULT border border-dashed border-light-outline-variant dark:border-dark-outline-variant cursor-pointer hover:border-accent-teal text-body-sm text-secondary-text">
            <Upload className="w-4 h-4" />
            <span>Upload JPEG / PNG / WebP</span>
            <input type="file" accept="image/*" multiple onChange={handleImageChange} className="hidden" />
          </label>
          {images.length > 0 && (
            <div className="flex gap-2 mt-2 flex-wrap">
              {images.map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt="Attachment preview"
                  className="w-16 h-16 object-cover rounded-DEFAULT border border-light-outline"
                />
              ))}
            </div>
          )}
        </div>

        <button
          type="submit"
          className="w-full py-2.5 rounded-DEFAULT bg-primary-navy hover:bg-deep-navy text-white font-medium text-body-md"
        >
          Submit Maintenance Report
        </button>
      </form>
    </div>
  );
};

export const MyReportedIssuesPage: React.FC = () => {
  const { user } = useAuth();
  const { issues } = useData();
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = issues
    .filter((i) => i.reportedById === user?.id || user?.role === 'DEAN')
    .filter(
      (i) =>
        !search ||
        i.complaintId.toLowerCase().includes(search.toLowerCase()) ||
        i.locationDescription.toLowerCase().includes(search.toLowerCase())
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-headline-lg font-semibold">My Reported Issues &amp; Tracker</h1>
          <p className="text-body-sm text-secondary-text mt-0.5">
            Track live repair progress by Complaint ID.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Track Complaint ID (CMP-...)"
            className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-body-sm"
          />
        </div>
      </div>

      <div className="space-y-3">
        {filtered.map((iss) => {
          const isOpen = expandedId === iss.id;
          return (
            <div
              key={iss.id}
              className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-4 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-mono-sm font-semibold text-accent-teal">
                      {iss.complaintId}
                    </span>
                    <PriorityBadge priority={iss.priority} />
                    <IssueStatusBadge status={iss.status} />
                  </div>
                  <div className="font-medium mt-1">{iss.locationDescription}</div>
                  <div className="text-body-sm text-secondary-text">{iss.description}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : iss.id)}
                  className="px-3 py-1.5 rounded-DEFAULT border border-light-outline dark:border-dark-outline text-body-sm hover:border-accent-teal self-start sm:self-center"
                >
                  {isOpen ? 'Hide Timeline' : 'View Timeline'}
                </button>
              </div>

              {isOpen && (
                <div className="pt-3 border-t border-light-outline dark:border-dark-outline space-y-2.5 pl-4 border-l-2 ml-2">
                  {iss.history.map((h) => (
                    <div key={h.id} className="text-body-sm">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{h.status}</span>
                        <span className="text-[11px] text-secondary-text inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(h.timestamp).toLocaleString()}
                        </span>
                      </div>
                      <div className="text-secondary-text">
                        {h.note} ({h.changedBy})
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
