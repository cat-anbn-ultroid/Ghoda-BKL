import mongoose from 'mongoose';

const { Schema } = mongoose;

const UserSchema = new Schema({
  username: { type: String, required: true, trim: true, maxlength: 40 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  chessComUsername: { type: String, default: 'v_weasleyy' },
  createdAt: { type: Date, default: Date.now }
});

const GameSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  externalId: { type: Number, required: true },
  headers: { type: Schema.Types.Mixed, default: {} },
  pgn: { type: String, default: '' },
  moves: { type: [String], default: [] },
  playerColor: { type: String, enum: ['white', 'black'], required: true },
  outcome: { type: String, default: 'unknown' },
  playerRating: Number,
  opponentRating: Number,
  opponent: String,
  date: String,
  timeControl: String,
  plies: Number
}, { timestamps: true });
GameSchema.index({ userId: 1, externalId: 1 }, { unique: true });
GameSchema.index({ userId: 1, date: -1 });

const AnalysisSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  gameId: { type: Schema.Types.ObjectId, ref: 'Game', required: true },
  externalGameId: { type: Number, required: true },
  depth: Number,
  complete: { type: Boolean, default: false },
  averageCpl: Number,
  moves: { type: [Schema.Types.Mixed], default: [] },
  analysedAt: Date
}, { timestamps: true });
AnalysisSchema.index({ userId: 1, externalGameId: 1 }, { unique: true });

const PuzzleSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  gameId: { type: Schema.Types.ObjectId, ref: 'Game', required: true },
  externalGameId: Number,
  ply: Number,
  fen: { type: String, required: true },
  sideToMove: { type: String, enum: ['w', 'b'], required: true },
  solutionUci: { type: String, required: true },
  solutionSan: String,
  pv: { type: [String], default: [] },
  playedUci: String,
  playedSan: String,
  classification: { type: String, enum: ['Blunder', 'Mistake', 'Inaccuracy'], required: true },
  cpl: Number,
  phase: String,
  moveType: String,
  opponent: String,
  gameDate: String,
  attempts: { type: Number, default: 0 },
  solved: { type: Boolean, default: false },
  solvedAt: Date,
  lastAttemptAt: Date,
  geminiExplanation: String,
  tags: { type: [String], default: [] }
}, { timestamps: true });
PuzzleSchema.index({ userId: 1, externalGameId: 1, ply: 1 }, { unique: true });
PuzzleSchema.index({ userId: 1, solved: 1, cpl: -1 });

export const User = mongoose.model('User', UserSchema);
export const Game = mongoose.model('Game', GameSchema);
export const Analysis = mongoose.model('Analysis', AnalysisSchema);
export const Puzzle = mongoose.model('Puzzle', PuzzleSchema);
