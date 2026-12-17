import { config } from '../config.ts';
import { openDatabase } from '../db.ts';
import { seed } from '../seed.ts';

const db = openDatabase(config.databasePath);
seed({ db, now: config.now, me: config.currentUser });
db.close();
console.log('The demo board is back to its starting point.');
