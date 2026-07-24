/**
 * TrainDataProvider 抽象契约（可替换上游）
 *
 * interface TrainDataProvider {
 *   getStationDayBoard(station, date, direction): Promise<BoardRow[]>
 *   getTrainDetail(trainCode, date): Promise<TrainDetail>
 * }
 *
 * BoardRow:
 * {
 *   trainCode, startStation, endStation,
 *   departTime, departDateTime, arriveTime?, arriveDateTime?,
 *   waitingRoom, ticketGate, waitingGateText,
 *   status, statusType
 * }
 */

module.exports = {}
