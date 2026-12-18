import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  PlusCircle,
  ClipboardList,
  Map,
  Sparkles,
  Upload,
  Camera,
  X,
  CheckCircle2,
  Search,
  Clock,
  CalendarCheck,
  AlertTriangle,
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { api, ApiError } from '../../api/client';
import { KpiCard } from '../../components/KpiCard';
import { IssueStatusBadge, PriorityBadge } from '../../components/StatusBadge';
import { IssueCategory, IssueLocationType } from '../../types';
import { getTodayDateStr } from '../../utils/date';
import { detectFaceInDataUrl, isMeaninglessText } from '../../utils/spamDetector';

export const StudentDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const { issues, bookings } = useData();
  const today = getTodayDateStr();

  const myIssues = issues.filter((i) => i.reportedById === user?.id);
  const todaySessions = bookings.filter(
    (b) => b.bookingDate === today && b.status === 'CONFIRMED'
  ).length;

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
          title="No. of Sessions"
          value={todaySessions}
          subtitle="Confirmed lectures & labs today"
          icon={<CalendarCheck className="w-5 h-5" />}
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
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[12px] text-secondary-text">
                    {iss.assignedStaffName ? (
                      <span className="text-accent-teal font-medium">
                        Assigned to: {iss.assignedStaffName}
                      </span>
                    ) : (
                      <span className="italic">Pending staff assignment</span>
                    )}
                    {iss.routedToHodName && (
                      <span>• HOD: {iss.routedToHodName}</span>
                    )}
                  </div>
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

  const allowedClassrooms = classrooms.filter((c) => {
    if (c.isSharedComplex || c.buildingId === 'b-alhc') return true;
    return Boolean(user?.departmentCode && c.departmentCode === user.departmentCode);
  });

  const preselectedRoom = params.get('room') || '';
  const validPreselectedRoom = allowedClassrooms.some((c) => c.id === preselectedRoom)
    ? preselectedRoom
    : '';
  const [locationType, setLocationType] = useState<IssueLocationType>('CLASSROOM');
  const [classroomId, setClassroomId] = useState(
    validPreselectedRoom || allowedClassrooms[0]?.id || ''
  );
  const [buildingId, setBuildingId] = useState(buildings[0]?.id || '');
  const [locationDescription, setLocationDescription] = useState('');
  const [description, setDescription] = useState('');
  const [isSafetyHazard, setIsSafetyHazard] = useState(false);
  const [makesRoomUnusable, setMakesRoomUnusable] = useState(false);
  const [images, setImages] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdComplaintId, setCreatedComplaintId] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraFaceWarning, setCameraFaceWarning] = useState<string | null>(null);
  const [checkingCapture, setCheckingCapture] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameCheckInFlightRef = useRef(false);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
    setCameraFaceWarning(null);
    setCheckingCapture(false);
    frameCheckInFlightRef.current = false;
  };

  useEffect(() => {
    if (classroomId && !allowedClassrooms.some((c) => c.id === classroomId)) {
      setClassroomId(allowedClassrooms[0]?.id || '');
    } else if (!classroomId && allowedClassrooms.length > 0) {
      setClassroomId(allowedClassrooms[0].id);
    }
  }, [user?.departmentCode, classrooms.length]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const openCamera = async () => {
    if (images.length >= 5) return;
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not supported in this browser.');
      setCameraOpen(true);
      return;
    }
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError('Unable to access camera. Please allow camera permission or upload a photo instead.');
    }
  };

  const checkBlobWithGemini = async (blob: Blob, fallbackDataUrl?: string): Promise<{ detected: boolean; reason?: string }> => {
    try {
      const formData = new FormData();
      formData.append('images', blob, 'frame.jpg');
      const res = await api.checkPhoto(formData);
      if (res.containsHumanOrFace) {
        return { detected: true, reason: res.reason };
      }
      if (res.checkedBy === 'gemini') {
        return { detected: false };
      }
    } catch {
      // Fall back to browser FaceDetector if backend is unreachable
    }
    if (fallbackDataUrl && (await detectFaceInDataUrl(fallbackDataUrl))) {
      return { detected: true };
    }
    return { detected: false };
  };

  useEffect(() => {
    if (!cameraOpen || cameraError) return;

    const inspectLiveFrame = async () => {
      const video = videoRef.current;
      if (!video || !video.videoWidth || !video.videoHeight || frameCheckInFlightRef.current) {
        return;
      }
      frameCheckInFlightRef.current = true;
      try {
        const scale = Math.min(1, 480 / video.videoWidth);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/jpeg', 0.7)
        );
        if (!blob) return;
        const result = await checkBlobWithGemini(blob, canvas.toDataURL('image/jpeg', 0.7));
        if (result.detected) {
          setCameraFaceWarning(
            result.reason
              ? `Human face detected: ${result.reason} Please point the camera only at the maintenance issue.`
              : 'Human face detected. Please point the camera only at the maintenance issue.'
          );
        } else {
          setCameraFaceWarning(null);
        }
      } finally {
        frameCheckInFlightRef.current = false;
      }
    };

    const initialTimer = window.setTimeout(inspectLiveFrame, 400);
    const intervalId = window.setInterval(inspectLiveFrame, 1500);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [cameraOpen, cameraError]);

  const capturePhoto = async () => {
    if (cameraFaceWarning || checkingCapture) return;
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.85)
    );

    setCheckingCapture(true);
    try {
      const result = blob
        ? await checkBlobWithGemini(blob, dataUrl)
        : { detected: await detectFaceInDataUrl(dataUrl) };
      if (result.detected) {
        setCameraFaceWarning(
          result.reason
            ? `Human face detected: ${result.reason} Please point the camera only at the maintenance issue.`
            : 'Human face detected. Please point the camera only at the maintenance issue.'
        );
        return;
      }
      setImages((prev) => [...prev, dataUrl].slice(0, 5));
      setSubmitError(null);
      stopCamera();
    } finally {
      setCheckingCapture(false);
    }
  };

  const classifyLocally = (text: string): IssueCategory => {
    const lower = text.toLowerCase();
    if (/\b(projector|smart\s*board|hdmi|screen|display|vga)\b/.test(lower)) {
      return 'PROJECTOR_SMART_BOARD';
    }
    if (/\b(spark|power|light|switch|electric|socket|wire|fan|breaker|outlet)\b/.test(lower)) {
      return 'ELECTRICAL';
    }
    if (/\b(water|leak|pipe|tap|flush|sink|drain|plumb|washroom)\b/.test(lower)) {
      return 'PLUMBING';
    }
    if (/\b(ac|cooling|air\s*condition|hvac|thermostat|vent)\b/.test(lower)) {
      return 'AIR_CONDITIONING';
    }
    if (/\b(wifi|wi-fi|network|internet|lan|router|ethernet|connectivity)\b/.test(lower)) {
      return 'INTERNET_NETWORK';
    }
    if (/\b(shortage|missing|not enough|need more|extra chair|extra desk)\b/.test(lower)) {
      return 'FURNITURE_SHORTAGE';
    }
    if (/\b(chair|desk|bench|table|podium|hinge|broken|crack)\b/.test(lower)) {
      return 'FURNITURE_DEFECT';
    }
    if (/\b(clean|dirty|trash|garbage|spill|dust|stain|odor|smell|mop)\b/.test(lower)) {
      return 'CLEANING';
    }
    if (/\b(wifi|network|internet|lan|router|ethernet)\b/.test(lower)) {
      return 'INTERNET_NETWORK';
    }
    return 'OTHER';
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 5 - images.length);
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = async () => {
        if (typeof reader.result === 'string') {
          const dataUrl = reader.result;
          const result = await checkBlobWithGemini(file, dataUrl);
          if (result.detected) {
            setSubmitError(
              result.reason
                ? `Photos containing humans or faces are not allowed (${result.reason}). Please upload a photo showing only the maintenance issue.`
                : 'Photos containing humans or faces are not allowed. Please upload a photo showing only the maintenance issue.'
            );
            return;
          }
          setImages((prev) => [...prev, dataUrl].slice(0, 5));
          setSubmitError(null);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || submitting) return;
    setSubmitError(null);

    if (locationDescription.trim() && isMeaninglessText(locationDescription, { allowShortCode: true })) {
      setSubmitError('Please enter meaningful words for the specific location spot.');
      return;
    }

    if (isMeaninglessText(description)) {
      setSubmitError('Please enter meaningful words describing the problem.');
      return;
    }

    if (images.length === 0) {
      setSubmitError('Please upload or capture at least one photo of the issue.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    for (const img of images) {
      try {
        const imgRes = await fetch(img);
        const imgBlob = await imgRes.blob();
        const check = await checkBlobWithGemini(imgBlob, img);
        if (check.detected) {
          setSubmitting(false);
          setSubmitError(
            check.reason
              ? `Photos containing humans or faces are not allowed (${check.reason}). Please upload a photo showing only the maintenance issue.`
              : 'Photos containing humans or faces are not allowed. Please upload a photo showing only the maintenance issue.'
          );
          return;
        }
      } catch {
        if (await detectFaceInDataUrl(img)) {
          setSubmitting(false);
          setSubmitError(
            'Photos containing humans or faces are not allowed. Please upload a photo showing only the maintenance issue.'
          );
          return;
        }
      }
    }

    let detectedCategory: IssueCategory = classifyLocally(description);
    let aiPredictedCategory: IssueCategory | undefined;
    let aiConfidence: number | undefined;
    let aiSummary: string | undefined;

    try {
      const formData = new FormData();
      formData.append('description', description || 'Maintenance issue reported with photo');
      formData.append('locationType', locationType);
      formData.append('isSafetyHazard', String(isSafetyHazard));
      for (let i = 0; i < images.length; i++) {
        const res = await fetch(images[i]);
        const blob = await res.blob();
        formData.append('images', blob, `issue-photo-${i + 1}.jpg`);
      }
      const aiRes = await api.classifyIssue(formData);
      if (typeof aiRes?.predictedCategory === 'string') {
        aiPredictedCategory = aiRes.predictedCategory as IssueCategory;
        if (aiRes.predictedCategory !== 'OTHER' || detectedCategory === 'OTHER') {
          detectedCategory = aiRes.predictedCategory as IssueCategory;
        }
      }
      if (typeof aiRes?.confidence === 'number') aiConfidence = aiRes.confidence;
      if (typeof aiRes?.summary === 'string') aiSummary = aiRes.summary;
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        setSubmitting(false);
        setSubmitError(err.message);
        return;
      }
      // Fallback to local classification when backend/AI endpoint is unavailable
    }

    const room = allowedClassrooms.find((c) => c.id === classroomId);
    if (locationType === 'CLASSROOM' && !room) {
      setSubmitting(false);
      setSubmitError('Please select a valid classroom.');
      return;
    }
    const derivedBuildingId = locationType === 'CLASSROOM' && room ? room.buildingId : buildingId;
    const derivedFloorId = locationType === 'CLASSROOM' && room ? room.floorId : floors.find((f) => f.buildingId === buildingId)?.id;
    const finalLocationDesc =
      locationType === 'CLASSROOM' && room
        ? `${room.roomCode} — ${room.name}${locationDescription ? ` (${locationDescription})` : ''}`
        : locationDescription || 'General Campus Area';

    const res = await createIssue({
      reportedById: user.id,
      reportedByName: user.fullName,
      reporterRole: user.role,
      reporterDepartmentCode: user.departmentCode || 'IT',
      buildingId: derivedBuildingId,
      floorId: derivedFloorId,
      classroomId: locationType === 'CLASSROOM' ? classroomId : undefined,
      locationType,
      locationDescription: finalLocationDesc,
      category: detectedCategory,
      aiPredictedCategory,
      aiConfidence,
      aiSummary,
      isSafetyHazard,
      makesRoomUnusable,
      description,
      images,
    });
    setSubmitting(false);
    if (!res.ok || !res.issue) {
      setSubmitError(res.error || 'Could not submit issue to server.');
      return;
    }
    const issue = res.issue;
    setCreatedComplaintId(
      `${issue.complaintId}|${issue.routedToHodName || ''}|${issue.reporterDepartmentCode || user.departmentCode || ''}|${issue.category}|${issue.assignedStaffName || ''}`
    );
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
          . Auto-classified as{' '}
          <strong>{(createdComplaintId.split('|')[3] || 'OTHER').replace(/_/g, ' ')}</strong>, routed to{' '}
          <strong>{createdComplaintId.split('|')[1] || 'Department HOD'}</strong> (
          {createdComplaintId.split('|')[2] || 'Dept'} HOD)
          {createdComplaintId.split('|')[4] ? (
            <>
              {' '}and assigned to <strong>{createdComplaintId.split('|')[4]}</strong>
            </>
          ) : null}
          {' '}and visible to the Dean.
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
              <label className="block text-label-lg font-medium mb-1">
                Classroom ({user?.departmentCode ? `${user.departmentCode} Dept or ALHC` : 'ALHC'})
              </label>
              <select
                value={classroomId}
                onChange={(e) => setClassroomId(e.target.value)}
                className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
              >
                {allowedClassrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.roomCode} — {c.name} ({c.isSharedComplex || c.buildingId === 'b-alhc' ? 'ALHC Shared' : `${c.departmentCode} Dept`})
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
          <div className="flex items-center justify-between mb-1">
            <label className="block text-label-lg font-medium">Problem Description</label>
            <span className="inline-flex items-center gap-1 text-[11px] text-accent-teal font-medium">
              <Sparkles className="w-3 h-3" /> Auto-Classified from Description &amp; Photos
            </span>
          </div>
          <textarea
            rows={3}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what is broken or unsafe (automatically classified & routed to the right staff)..."
            className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
          />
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
          <label className="block text-label-lg font-medium mb-1">Attach Photos * (1–5 required)</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={openCamera}
              disabled={images.length >= 5}
              className="flex items-center justify-center gap-2 p-4 rounded-DEFAULT border border-dashed border-light-outline-variant dark:border-dark-outline-variant cursor-pointer hover:border-accent-teal text-body-sm text-secondary-text disabled:opacity-50"
            >
              <Camera className="w-4 h-4 text-accent-teal" />
              <span>Click Picture</span>
            </button>
            <label
              className={`flex items-center justify-center gap-2 p-4 rounded-DEFAULT border border-dashed border-light-outline-variant dark:border-dark-outline-variant cursor-pointer hover:border-accent-teal text-body-sm text-secondary-text ${
                images.length >= 5 ? 'opacity-50 pointer-events-none' : ''
              }`}
            >
              <Upload className="w-4 h-4 text-accent-teal" />
              <span>Upload Pictures (JPEG / PNG)</span>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleImageChange}
                className="hidden"
              />
            </label>
          </div>
          {images.length > 0 && (
            <div className="flex gap-2 mt-3 flex-wrap">
              {images.map((src, i) => (
                <div key={i} className="relative">
                  <img
                    src={src}
                    alt={`Attachment preview ${i + 1}`}
                    className="w-16 h-16 object-cover rounded-DEFAULT border border-light-outline"
                  />
                  <button
                    type="button"
                    onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                    aria-label="Remove photo"
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-occupied text-white flex items-center justify-center shadow"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {submitError && (
          <div
            role="alert"
            className="p-3 rounded-DEFAULT bg-occupied-tint text-on-occupied-tint border border-occupied/30 text-body-sm"
          >
            {submitError}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 rounded-DEFAULT bg-primary-navy hover:bg-deep-navy text-white font-medium text-body-md disabled:opacity-60"
        >
          {submitting ? 'Classifying & Submitting...' : 'Submit Maintenance Report'}
        </button>
      </form>

      {cameraOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Capture issue photo"
          className="fixed inset-0 z-50 flex items-center justify-center bg-deep-navy/60 p-4"
        >
          <div className="w-full max-w-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-title-md font-semibold flex items-center gap-2">
                <Camera className="w-4 h-4 text-accent-teal" />
                Click Picture
              </h2>
              <button
                type="button"
                onClick={stopCamera}
                aria-label="Close camera"
                className="p-1 text-secondary-text hover:text-light-on-surface"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {cameraError ? (
              <div className="p-4 rounded-DEFAULT bg-occupied-tint text-on-occupied-tint text-body-sm">
                {cameraError}
              </div>
            ) : (
              <>
                <div className="rounded-DEFAULT overflow-hidden bg-black aspect-video">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                </div>
                {cameraFaceWarning && (
                  <div className="p-3 rounded-DEFAULT bg-occupied-tint text-on-occupied-tint text-body-sm font-medium flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{cameraFaceWarning}</span>
                  </div>
                )}
              </>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={stopCamera}
                className="px-4 py-2 rounded-DEFAULT border border-light-outline dark:border-dark-outline text-body-sm"
              >
                Cancel
              </button>
              {!cameraError && (
                <button
                  type="button"
                  onClick={capturePhoto}
                  disabled={Boolean(cameraFaceWarning) || checkingCapture}
                  className="px-4 py-2 rounded-DEFAULT bg-primary-navy hover:bg-deep-navy text-white text-body-sm font-medium inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Camera className="w-4 h-4" />
                  {checkingCapture ? 'Checking...' : 'Capture Photo'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const MyReportedIssuesPage: React.FC = () => {
  const { user } = useAuth();
  const { issues, appealSpamIssue } = useData();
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
            aria-label="Track Complaint ID"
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
                    {iss.spamStatus === 'QUARANTINED' ? (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-reserved-tint text-reserved">
                        Under review
                      </span>
                    ) : (
                      <IssueStatusBadge status={iss.status} />
                    )}
                  </div>
                  <div className="font-medium mt-1">{iss.locationDescription}</div>
                  <div className="text-body-sm text-secondary-text">{iss.description}</div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[12px] text-secondary-text">
                    {iss.assignedStaffName ? (
                      <span className="text-accent-teal font-medium">
                        Assigned to: {iss.assignedStaffName}
                      </span>
                    ) : (
                      <span className="italic">Pending staff assignment</span>
                    )}
                    {iss.routedToHodName && (
                      <span>• HOD: {iss.routedToHodName}</span>
                    )}
                  </div>
                  {iss.spamStatus === 'CONFIRMED_SPAM' && iss.status === 'REJECTED' && (
                    <div className="mt-1.5 flex items-center gap-2 text-[12px] text-occupied">
                      <span>Rejected: {iss.resolutionNotes || 'Not a valid maintenance report'}</span>
                      {!iss.appealed && (
                        <button
                          type="button"
                          onClick={() => appealSpamIssue(iss.id)}
                          className="px-2.5 py-0.5 rounded-DEFAULT border border-accent-teal text-accent-teal hover:bg-accent-teal/10 font-medium"
                        >
                          Appeal
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  aria-expanded={isOpen}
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
