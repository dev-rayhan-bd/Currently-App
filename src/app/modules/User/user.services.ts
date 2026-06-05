import AppError from "../../errors/AppError";
import { TEditProfile, UserSearchableFields } from "./user.constant";
import httpStatus from 'http-status';
import { UserModel } from "./user.model";
import QueryBuilder from "../../builder/QueryBuilder";
import { WaveModel } from "../wave/wave.model";
import { RippleModel } from "../ripple/ripple.model";
import moment from "moment";
import { Types } from "mongoose";






const calculateStreak = (completedDates: Date[]): number => {
  if (completedDates.length === 0) return 0;

  const uniqueDates = [
    ...new Set(completedDates.map((d) => new Date(d).toISOString().split('T')[0])),
  ].sort((a, b) => new Date(b).getTime() - new Date(a).getTime()); 

  let streak = 0;
  let today = new Date();
  let currentDate = new Date(today.toISOString().split('T')[0]);


  const lastCompletedDate = new Date(uniqueDates[0]);
  const diffInDays = Math.floor(
    (currentDate.getTime() - lastCompletedDate.getTime()) / (1000 * 3600 * 24)
  );


  if (diffInDays > 1) return 0;


  let checkDate = lastCompletedDate;

  for (let i = 0; i < uniqueDates.length; i++) {
    const d = new Date(uniqueDates[i]);
    
    if (i === 0) {
      streak++;
    } else {
      const prevDate = new Date(uniqueDates[i - 1]);
      const diff = Math.floor(
        (prevDate.getTime() - d.getTime()) / (1000 * 3600 * 24)
      );

      if (diff === 1) {
        streak++;
      } else {
        break; 
      }
    }
  }

  return streak;
};




const updateProfileFromDB = async (id: string, payload: TEditProfile) => {
  if (payload.firstName && payload.lastName) {
    payload.fullName = `${payload.firstName} ${payload.lastName}`;
  }
  
  const result = await UserModel.findByIdAndUpdate(id, payload, { new: true });
  return result;
};

const getMyProfileFromDB = async (userId: string) => {
  const uId = new Types.ObjectId(userId);

  const result = await UserModel.aggregate([
    { $match: { _id: uId } },
    {
      $lookup: {
        from: 'waves',
        localField: '_id',
        foreignField: 'user',
        as: 'waves'
      }
    },
    {
      $lookup: {
        from: 'ripples',
        localField: '_id',
        foreignField: 'user',
        as: 'ripples'
      }
    },
    {
      $project: {
        firstName: 1,
        lastName: 1,
        fullName: 1,
        image: 1,
        schoolName: 1,
        grade: { $ifNull: ["$grade", "Not set"] },
        email: 1,
        isClassroomConnected: 1,
        lastSyncedAt: 1,
        activeClassesCount: { $ifNull: ["$activeClassesCount", 0] },
        
      
        totalWaves: { $size: { $filter: { input: "$waves", as: "w", cond: { $eq: ["$$w.isDeleted", false] } } } },
        totalRipples: { $size: { $filter: { input: "$ripples", as: "r", cond: { $eq: ["$$r.status", "completed"] } } } },
        

        totalFocusSeconds: { $sum: "$ripples.timeSpent" },
        

        syncedAssignments: { $size: { $filter: { input: "$ripples", as: "r", cond: { $eq: ["$$r.source", "google-classroom"] } } } }
      }
    }
  ]);

  if (!result || result.length === 0) return null;

  const profile = result[0];
    const completedRipples = await RippleModel.find({
    user: uId,
    status: 'completed',
    isDeleted: false
  }).select('completedAt');
 const completedDates = completedRipples
    .map((r) => r.completedAt)
    .filter((d): d is Date => !!d);


  const currentStreak = calculateStreak(completedDates);

  const hours = Math.floor(profile.totalFocusSeconds / 3600);
  
  // 'Last Synced'
  const lastSyncedText = profile.lastSyncedAt 
    ? moment(profile.lastSyncedAt).fromNow() 
    : "Never synced";

  return {
    userInfo: {
      fullName: profile.fullName,
      schoolName: profile.schoolName,
      grade: profile.grade,
      email: profile.email,
      image: profile.image
    },
    stats: {
      waves: profile.totalWaves,
      ripples: profile.totalRipples,
      focus: `${hours}h`,
      streak: currentStreak
    },
    googleClassroom: {
      isConnected: profile.isClassroomConnected,
      activeClasses: profile.activeClassesCount,
      syncedAssignments: profile.syncedAssignments,
      lastSynced: lastSyncedText
    }
  };
};

const getAllUserFromDB = async (query: Record<string, unknown>) => {

  const baseQuery = UserModel.find(); 

  const userQuery = new QueryBuilder(baseQuery, query)
    .search(UserSearchableFields)
    .filter()
    .sort()
    .paginate()
    .fields();

  const result = await userQuery.modelQuery;
  const meta = await userQuery.countTotal();


  if (!result || result.length === 0) {
    return { meta, result: [] };
  }


  const userIds = result.map(user => user._id);
  const sessionStats = await RippleModel.aggregate([
    { $match: { user: { $in: userIds }, status: 'completed', isDeleted: false } },
    { $group: { _id: "$user", completedCount: { $sum: 1 } } }
  ]);

  const finalResult = result.map(user => {
    const userObj = user.toObject();
    const sessionData = sessionStats.find(s => s._id.toString() === user._id.toString());
    return {
      ...userObj,
      sessionCount: sessionData ? sessionData.completedCount : 0
    };
  });

  return { meta, result: finalResult };
};

const blockUserFromDB = async (id: string, status: 'in-progress' | 'blocked') => {
  const result = await UserModel.findByIdAndUpdate(id, { status }, { new: true });
  return result;
};


const deleteMyAccountFromDB = async (userId: string, password?: string) => {
  const user = await UserModel.findById(userId).select('+password');
  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, 'User not found!');
  }


  if (user.password && password) {
    const isPasswordMatched = await UserModel.isPasswordMatched(password, user.password);
    if (!isPasswordMatched) {
      throw new AppError(httpStatus.FORBIDDEN, 'Incorrect password! Account deletion failed.');
    }
  }


  await UserModel.findByIdAndUpdate(userId, { isDeleted: true, status: 'blocked' });

  //(Cascading Soft Delete)
  await WaveModel.updateMany({ user: userId }, { isDeleted: true });
  await RippleModel.updateMany({ user: userId }, { isDeleted: true });

  return null;
};

const generateLinkCodeForStudent = async (userId: string) => {
  const student = await UserModel.findById(userId);
  if (!student || student.role !== 'student') {
    throw new AppError(httpStatus.BAD_REQUEST, "Only students can generate a link code");
  }

  // (e.g., 458291)
  const code = Math.floor(100000 + Math.random() * 900000).toString();


  await UserModel.findByIdAndUpdate(userId, {
    linkCode: code,
    linkCodeExpires: new Date(Date.now() + 10 * 60 * 1000) // 10 minutes from now
  });

  return { linkCode: code };
};

const linkStudentToParentByCode = async (parentId: string, code: string) => {

  const student = await UserModel.findOne({
    linkCode: code,
    linkCodeExpires: { $gt: new Date() }, 
    role: 'student'
  });

  if (!student) {
    throw new AppError(httpStatus.UNAUTHORIZED, "Invalid or expired invitation code!");
  }


  const parent = await UserModel.findByIdAndUpdate(
    parentId,
    { $addToSet: { children: student._id } },
    { new: true }
  );

  
  await UserModel.findByIdAndUpdate(student._id, {
    linkCode: null,
    linkCodeExpires: null
  });

  return { message: `Successfully linked to ${student.firstName}'s account!` };
};
const getMyChildrenFromDB = async (parentId: string) => {
  const parent = await UserModel.findById(parentId).populate({
    path: 'children',
    select: 'firstName lastName email image schoolName grade isClassroomConnected'
  });
  
  if (!parent) throw new AppError(httpStatus.NOT_FOUND, "Parent not found");
  
  return parent.children;
};
export const UserServices = {
  updateProfileFromDB,
  getMyProfileFromDB,
  getAllUserFromDB,
  blockUserFromDB,
linkStudentToParentByCode,
generateLinkCodeForStudent,
  deleteMyAccountFromDB,
  getMyChildrenFromDB
};