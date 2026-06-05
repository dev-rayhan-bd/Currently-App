import httpStatus from 'http-status';
import AppError from '../../errors/AppError';
import { WaveModel } from './wave.model';

import QueryBuilder from '../../builder/QueryBuilder';
import { RippleModel } from '../ripple/ripple.model';
import { Types } from 'mongoose';

const createWaveIntoDB = async (userId: string, payload: any) => {
  payload.user = userId;
  return await WaveModel.create(payload);
};

const setupManualRipplesIntoDB = async (
  userId: string, 
  waveId: string, 
  count: number, 
  duration: number,
  titles?: string[] 
) => {
  const wave = await WaveModel.findOne({ _id: waveId, user: userId });
  if (!wave) throw new AppError(httpStatus.NOT_FOUND, 'Wave not found!');

  const ripples = Array.from({ length: count }).map((_, i) => ({
     waveId: new Types.ObjectId(waveId),
    user: userId,

    title: titles && titles[i] ? titles[i] : `${wave.title} - Session ${i + 1}`,
    duration,
    status: 'not-started',
    order: i + 1
  }));

  const result = await RippleModel.insertMany(ripples);
  

  await WaveModel.findByIdAndUpdate(waveId, { totalRipples: count });
  
  return result;
};

const getMyWavesFromDB = async (userId: string, query: Record<string, unknown>) => {
  const waveQuery = new QueryBuilder(WaveModel.find({ user: userId }), query)
    .search(['title', 'subject'])
    .filter()
    .sort()
    .paginate()
    .fields();
  
  const result = await waveQuery.modelQuery;
  const meta = await waveQuery.countTotal();
  return { meta, result };
};

const getSingleWaveFromDB = async (userId: string, id: string) => {

  const wave = await WaveModel.findOne({ _id: id, user: userId });
  
  if (!wave) {
    throw new AppError(httpStatus.NOT_FOUND, "Wave not found!");
  }

  const ripples = await RippleModel.find({ 
    waveId: id, 
    user: userId,
    isDeleted: { $ne: true } 
  }).sort({ order: 1 });

  const progressPercentage = wave.totalRipples > 0 
    ? Math.round((wave.completedRipples / wave.totalRipples) * 100) 
    : 0;

  return {
    wave,           
    ripples,         
    progressPercentage 
  };
};

const updateWaveInDB = async (userId: string, id: string, payload: any) => {
  const result = await WaveModel.findOneAndUpdate({ _id: id, user: userId }, payload, { new: true });
  if (!result) throw new AppError(httpStatus.NOT_FOUND, 'Wave not found or unauthorized!');
  return result;
};

const deleteWaveFromDB = async (userId: string, id: string) => {
  const result = await WaveModel.findOneAndUpdate({ _id: id, user: userId }, { isDeleted: true }, { new: true });
  if (!result) throw new AppError(httpStatus.NOT_FOUND, 'Wave not found!');
  
  // Cascading soft delete for ripples
  await RippleModel.updateMany({ waveId: id }, { isDeleted: true });
  return result;
};

const getWaveStatsFromDB = async (userId: string) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);


  const [activeWavesCount, ripplesTodayCount] = await Promise.all([
    WaveModel.countDocuments({ user: userId, status: 'active', isDeleted: false }),
    RippleModel.countDocuments({ 
      user: userId, 
      status: { $ne: 'completed' },
      dueDate: { $gte: today, $lt: tomorrow } 
    })
  ]);


  const allWaves = await WaveModel.find({ user: userId, isDeleted: false }).sort({ createdAt: -1 });

  const stats = {
    summary: {
      activeWaves: activeWavesCount,
      ripplesToday: ripplesTodayCount,
    },
    waves: {
      inProgress: allWaves.filter(w => w.completedRipples > 0 && w.completedRipples < w.totalRipples),
      notStarted: allWaves.filter(w => w.completedRipples === 0),
      completed: allWaves.filter(w => w.completedRipples >= w.totalRipples && w.totalRipples > 0)
    }
  };

  return stats;
};



export const WaveServices = {
  createWaveIntoDB,
  setupManualRipplesIntoDB,
  getMyWavesFromDB,
  getSingleWaveFromDB,
  updateWaveInDB,
  deleteWaveFromDB,
  getWaveStatsFromDB
};