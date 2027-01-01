import { removePlansOfUnassignedEmployees, type DoctorAssignment } from "@/lib/doctor-reassign";
import { itemRoutes } from "@/lib/sfa-crud";
import { doctorCrud } from "@/lib/sfa-entities";
import DoctorModel from "@/models/Doctor";

// Reassigning a doctor moves it to the new employee: the visits other
// employees had planned with it (not yet started) are removed.
export const { PATCH, DELETE } = itemRoutes(() => DoctorModel, {
  ...doctorCrud,
  afterUpdate: (before, after) =>
    removePlansOfUnassignedEmployees(before as DoctorAssignment, after as DoctorAssignment),
});
