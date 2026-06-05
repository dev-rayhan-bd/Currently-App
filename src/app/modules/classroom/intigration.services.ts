import { google } from 'googleapis';
import config from '../../config';
import { WaveModel } from '../wave/wave.model';
import { RippleModel } from '../ripple/ripple.model';
import { UserModel } from '../User/user.model';
import { createToken } from '../Auth/auth.utils';
import AppError from '../../errors/AppError';
import httpStatus from 'http-status';

const getOAuthClient = () => {
  return new google.auth.OAuth2(
    config.google_client_id,
    config.google_client_secret,
    config.google_redirect_uri
  );
};

const googleLoginAndSync = async (code: string) => {
  const client = getOAuthClient();

  try {

    const { tokens } = await client.getToken(code);
    client.setCredentials(tokens);

   
    const oauth2 = google.oauth2({ auth: client, version: 'v2' });
    const userInfo = await oauth2.userinfo.get();
    const { email, given_name, family_name, id: googleId, picture } = userInfo.data;

    if (!email) throw new AppError(httpStatus.BAD_REQUEST, "Email not found from Google");


    let user = await UserModel.findOne({ email });

    if (!user) {
      user = await UserModel.create({
        firstName: given_name || 'Google',
        lastName: family_name || 'User',
        fullName: `${given_name} ${family_name}`,
        email: email!,
        image: picture ?? "",
        role: 'student',
        googleId: googleId ?? "",
        isOtpVerified: true, 
        status: 'active',
        isClassroomConnected: true,
        googleRefreshToken: tokens.refresh_token ?? ""
      });
    } else {
      user = await UserModel.findByIdAndUpdate(
        user._id,
        { 
          isClassroomConnected: true, 
          googleRefreshToken: tokens.refresh_token || user.googleRefreshToken 
        },
        { new: true }
      );
    }

  
    const classroom = google.classroom({ version: 'v1', auth: client });
    const coursesRes = await classroom.courses.list({ courseStates: ['ACTIVE'] });
    const courses = coursesRes.data.courses || [];

    for (const course of courses) {
      const courseworkRes = await classroom.courses.courseWork.list({ courseId: course.id! });
      const assignments = courseworkRes.data.courseWork || [];

      for (const assignment of assignments) {
   
        const attachmentLinks: string[] = [];
        if (assignment.materials) {
          assignment.materials.forEach((material: any) => {
            if (material.driveFile) attachmentLinks.push(material.driveFile.driveFile.alternateLink);
            else if (material.link) attachmentLinks.push(material.link.url);
          });
        }


        let dueDate: Date;
        if (assignment.dueDate) {
          dueDate = new Date(
            assignment.dueDate.year!,
            (assignment.dueDate.month! || 1) - 1,
            assignment.dueDate.day!,
            assignment.dueTime?.hours || 23,
            assignment.dueTime?.minutes || 59
          );
        } else {
          dueDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        }

  
        const existingWave = await WaveModel.findOne({ classroomId: assignment.id });
        const existingRipple = await RippleModel.findOne({ classroomId: assignment.id });
        if (existingWave || existingRipple) continue;

        const today = new Date();
        const daysRemaining = (dueDate.getTime() - today.getTime()) / (1000 * 3600 * 24);

        if (daysRemaining > 3) {
  
          await WaveModel.create({
            user: user!._id,
            title: assignment.title ?? 'Untitled Assignment',
            subject: course.name ?? 'General Subject',
            dueDate,
            files: attachmentLinks,
            source: 'google-classroom',
            classroomId: assignment.id ?? '',
            totalRipples: 4,
          });
        } else {

          let isPriority = false;
          let isOverdue = false;
          if (daysRemaining < 0) isOverdue = true;
          else if (daysRemaining <= 1.5) isPriority = true;

          await RippleModel.create({
            user: user!._id,
            title: assignment.title ?? 'Untitled Task',
            duration: 45,
            status: 'not-started',
            source: 'google-classroom',
            classroomId: assignment.id ?? '',
            dueDate,
            notes: attachmentLinks.length > 0 ? `Links: ${attachmentLinks.join(', ')}` : '',
            isPriority,
            isOverdue,
          });
        }
      }
    }



      user = await UserModel.findByIdAndUpdate(
      user!._id, 
      {
        lastSyncedAt: new Date(),
        activeClassesCount: courses.length,
        isClassroomConnected: true
      },
      { new: true } 
    );

    const jwtPayload = { userId: user!._id.toString(), role: user!.role };
    const accessToken = createToken(jwtPayload, config.jwt_access_secret!, config.jwt_access_expires_in!);
    const refreshToken = createToken(jwtPayload, config.jwt_refresh_secret!, config.jwt_refresh_expires_in!);

    return { accessToken, refreshToken, user };

  } catch (error: any) {
    console.error("GOOGLE API ERROR:", error.response?.data || error.message);
    if (error.message === 'invalid_grant') {
      throw new AppError(httpStatus.BAD_REQUEST, "Google code expired or already used. Please login again.");
    }
    throw new AppError(httpStatus.INTERNAL_SERVER_ERROR, "Google Login failed. Please try again.");
  }
};

const disconnectGoogleClassroomFromDB = async (userId: string) => {
    const result = await UserModel.findByIdAndUpdate(
      userId,
      { $set: { isClassroomConnected: false, googleRefreshToken: null } },
      { new: true }
    );
    if (!result) throw new AppError(httpStatus.NOT_FOUND, 'User not found!');
    return result;
};

const disconnectedUsers= async(userID:string)=>{
  const res = await UserModel.findByIdAndUpdate(
    userID,
    {$set:{isClassroomConnected: true}},
    {new:true}
  )
  if(!res) throw new AppError(httpStatus.NOT_FOUND,'User Not found')
return res
  }

export const refreshAndSyncClassroom = async (userId: string, refreshToken: string) => {
  const client = new google.auth.OAuth2(
    config.google_client_id,
    config.google_client_secret,
    config.google_redirect_uri
  );
  
  client.setCredentials({ refresh_token: refreshToken });

 
  await UserModel.findByIdAndUpdate(userId, { lastSyncedAt: new Date() });
};


export const IntegrationServices = {
  googleLoginAndSync,
  disconnectGoogleClassroomFromDB,
  refreshAndSyncClassroom,
  disconnectedUsers
};