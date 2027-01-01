import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { assignedElsewhere, NOT_YOUR_DOCTOR } from "@/lib/doctor-access";
import { CHECK_IN_RADIUS_METERS, distanceMeters } from "@/lib/geo";
import { istDateKey, requireEmployee } from "@/lib/labs-auth";
import { readJsonBody } from "@/lib/read-json";
import { dateKey } from "@/lib/visit-days";
import DoctorModel from "@/models/Doctor";
import EmployeeModel from "@/models/Employee";
import VisitModel from "@/models/Visit";

type LatLng = { lat: number; lng: number };

function toLatLng(lat: unknown, lng: unknown): LatLng | null {
  const a = Number(lat);
  const b = Number(lng);
  return lat != null && lng != null && Number.isFinite(a) && Number.isFinite(b) ? { lat: a, lng: b } : null;
}

/**
 * "I Am Here": the employee arrives at a planned visit, which opens it.
 *
 * For a doctor visit whose doctor has a saved location, the phone must be
 * within CHECK_IN_RADIUS_METERS of it. Doctors with no saved location can
 * still be checked in to (nothing to compare against).
 */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ visitId: string }> }
) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { employee } = auth;

  const { visitId } = await params;

  const body = (await readJsonBody(request)) as
    | {
        lat?: number;
        lng?: number;
        accuracy?: number;
        isMocked?: boolean;
      }
    | null;

  const visit = await VisitModel.findOne({ _id: visitId, employeeName: employee.name });

  if (!visit) {
    return NextResponse.json({ error: "Visit not found" }, { status: 404 });
  }

  if (visit.status !== "planned") {
    return NextResponse.json(
      { error: "Visit is not in planned status" },
      { status: 400 }
    );
  }

  // Only on the planned day (IST): tomorrow's visit waits for tomorrow.
  const today = istDateKey(new Date());
  const plannedDay = dateKey(visit.plannedDate);
  if (plannedDay && plannedDay !== today) {
    return NextResponse.json(
      {
        error:
          plannedDay > today
            ? `This visit is planned for ${plannedDay}. You can check in only on that day.`
            : `This visit was planned for ${plannedDay} and can no longer be checked in to.`,
      },
      { status: 400 }
    );
  }

  const here = toLatLng(body?.lat, body?.lng);
  const accuracy = Number(body?.accuracy);

  if (visit.visitType === "doctor") {
    // A doctor the admin has since assigned to another employee is no
    // longer this employee's to visit.
    type Assigned = { assignedEmployees?: string[] };
    const owners =
      visit.doctorId && mongoose.isValidObjectId(visit.doctorId)
        ? await DoctorModel.find({ _id: visit.doctorId }).select("assignedEmployees").lean<Assigned[]>()
        : visit.doctor?.trim()
          ? await DoctorModel.find({
              name: new RegExp(`^\\s*${visit.doctor.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i"),
            })
              .select("assignedEmployees")
              .limit(20)
              .lean<Assigned[]>()
          : [];
    if (owners.length && owners.every((d) => assignedElsewhere(d, employee.name))) {
      return NextResponse.json({ error: NOT_YOUR_DOCTOR }, { status: 403 });
    }

    if (body?.isMocked) {
      return NextResponse.json(
        { error: "A fake GPS (mock location) app is on. Turn it off to check in." },
        { status: 400 }
      );
    }

    // Prefer the doctor's current saved location; fall back to the one copied
    // at planning time (older planned visits kept it in `geo`).
    type DoctorLocation = { location?: { latitude?: number; longitude?: number } };
    let targets: LatLng[] = [];
    if (visit.doctorId && mongoose.isValidObjectId(visit.doctorId)) {
      const doctor = await DoctorModel.findById(visit.doctorId).select("location").lean<DoctorLocation>();
      const t = toLatLng(doctor?.location?.latitude, doctor?.location?.longitude);
      if (t) targets = [t];
    }
    if (!targets.length) {
      const t =
        toLatLng(visit.targetGeo?.lat, visit.targetGeo?.lng) ??
        (!visit.checkInAt ? toLatLng(visit.geo?.lat, visit.geo?.lng) : null);
      if (t) targets = [t];
    }
    if (!targets.length && visit.doctor?.trim()) {
      // Visits planned before doctorId was stored: find the doctor by name.
      // Same-name doctors: being near any of them is accepted.
      const escaped = visit.doctor.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const doctors = await DoctorModel.find({ name: new RegExp(`^\\s*${escaped}\\s*$`, "i") })
        .select("location")
        .limit(20)
        .lean<DoctorLocation[]>();
      targets = doctors.flatMap((d) => toLatLng(d.location?.latitude, d.location?.longitude) ?? []);
    }

    if (targets.length) {
      if (!here) {
        return NextResponse.json(
          { error: "Could not get your location. Turn on GPS and try again." },
          { status: 400 }
        );
      }
      const nearest = targets.reduce((best, t) => (distanceMeters(here, t) < distanceMeters(here, best) ? t : best));
      const target = nearest;
      const distance = Math.round(distanceMeters(here, target));
      if (distance > CHECK_IN_RADIUS_METERS) {
        const away = distance >= 1000 ? `${(distance / 1000).toFixed(1)} km` : `${distance} m`;
        return NextResponse.json(
          {
            error:
              `You are not at ${visit.doctor || "the doctor"}'s location: you are ${away} away. ` +
              `Go within ${CHECK_IN_RADIUS_METERS} m of the clinic to check in.`,
            distance,
            radius: CHECK_IN_RADIUS_METERS,
          },
          { status: 400 }
        );
      }
      visit.targetGeo = target;
      visit.checkInDistance = distance;
    }
  }

  const now = new Date();

  // Update visit to "open" status
  visit.status = "open";
  visit.checkInAt = now;
  visit.visitDate = istDateKey(now); // Set actual visit date

  if (here) {
    visit.geo = {
      ...here,
      accuracy: Number.isFinite(accuracy) ? accuracy : undefined,
    };

    // Update employee location
    await EmployeeModel.updateOne(
      { _id: employee.employeeId },
      { lastSeenAt: now, lastLocation: { ...here, accuracy, at: now } }
    );
  }

  await visit.save();

  return NextResponse.json({ visit });
}
