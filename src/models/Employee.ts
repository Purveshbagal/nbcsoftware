import mongoose, { Schema, type InferSchemaType } from "mongoose";

const employeeSchema = new Schema(
  {
    code: { type: String, trim: true },
    /** Full name, composed from first/middle/last. Everything else reads this. */
    name: { type: String, required: true, trim: true },
    firstName: { type: String, trim: true },
    middleName: { type: String, trim: true },
    lastName: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    contactNo: { type: String, trim: true },
    workType: { type: String, trim: true },
    assignTo: { type: String, trim: true },

    state: { type: String, trim: true, default: "Maharashtra" },
    district: { type: String, trim: true },
    taluka: { type: String, trim: true },
    village: { type: String, trim: true },
    city: { type: String, trim: true },
    address: { type: String, trim: true },
    division: { type: String, trim: true },
    zone: { type: String, trim: true },
    designation: { type: String, trim: true },
    /** Name of the immediate senior — the "See Hierarchy" view walks this field. */
    reportingTo: { type: String, trim: true },

    dateOfBirth: { type: String, trim: true },
    dateOfJoin: { type: String, trim: true },
    dateOfResignation: { type: String, trim: true },
    inactiveDate: { type: String, trim: true },
    inactiveReason: { type: String, trim: true },

    isActive: { type: Boolean, default: true },
    createdBy: { username: { type: String }, name: { type: String } },

    // NBC Labs mobile app sign-in. Kept apart from the User model on purpose:
    // NBC Pedia accounts cannot sign in to this app, and the other way round.
    appUsername: { type: String, trim: true, lowercase: true },
    /** Never returned by a query unless asked for with `+appPasswordHash`. */
    appPasswordHash: { type: String, select: false },
    appAccessEnabled: { type: Boolean, default: false },
    /**
     * One sign-in per unlock: set when the employee signs in to the app, so a
     * second sign-in (after logging out, or on another phone) is refused until
     * an administrator unlocks it again.
     */
    appLoginLocked: { type: Boolean, default: false },
    appLoginLockedAt: { type: Date },
    /** Bumped on every sign-in; tokens from older sign-ins stop working. */
    appSessionVersion: { type: Number, default: 0 },
    /** Payment limit in the Survey app. Usage is added up from the payments. */
    surveyLimit: {
      totalLimit: { type: Number, default: 0 }, // 0 = no limit set
      history: {
        type: [
          {
            _id: false,
            kind: { type: String, enum: ["raise", "set"] },
            amount: { type: Number },
            at: { type: Date },
            by: { username: { type: String }, name: { type: String } },
          },
        ],
        default: undefined,
      },
    },
    profilePicture: { type: String, trim: true },

    /** Last position the app reported, so the live map needs no aggregation. */
    lastLocation: {
      lat: { type: Number },
      lng: { type: Number },
      accuracy: { type: Number },
      battery: { type: Number },
      at: { type: Date },
    },
    lastSeenAt: { type: Date },
    deviceInfo: { type: String, trim: true },
  },
  { timestamps: true }
);

employeeSchema.index({ name: 1 });
employeeSchema.index(
  { appUsername: 1 },
  { unique: true, partialFilterExpression: { appUsername: { $type: "string" } } }
);

export type Employee = InferSchemaType<typeof employeeSchema>;

export default mongoose.models.Employee || mongoose.model("Employee", employeeSchema);
